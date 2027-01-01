import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import type { EntityState, HomeState } from "../home/home-state.ts";
import type { Log } from "../lib/log.ts";
import { waitBeforeRetry } from "../lib/retry.ts";
import { answerWithin, type Connection } from "./connection.ts";
import { type List, lists, parseStateChange } from "./messages.ts";
import { readList } from "./read-list.ts";
import type { Timings } from "./timings.ts";

type Options = {
	connection: Connection;
	home: HomeState;
	log: Log;
	timings: Timings;
	/** Aborted when this connection ends: nothing may reach `home` after that. */
	signal: AbortSignal;
	/** Called once, when every list has been loaded over this connection. */
	onLoaded: () => void;
};

/**
 * Follows the changes of one connection, then loads the whole home. Resolves
 * once changes are followed; lists are loaded, and retried, in the background.
 */
export async function synchronize(options: Options): Promise<void> {
	const { connection, home, log, timings, signal, onLoaded } = options;
	const missing = new Set(Object.values(lists).map(({ name }) => name));
	const reportedStates = new Set<string>();

	// Last change of each entity while all states are being loaded. It is always
	// at least as recent as the loaded one, so it wins.
	let changesDuringLoad: Map<string, EntityState | null> | null = new Map();

	function refresher<Item>(list: List<Item>, store: (items: Item[]) => void) {
		return createRefresher(options, list.name, async () => {
			const items = await readList(
				{ connection, log, timeoutMs: timings.answerTimeoutMs, signal },
				list,
			);
			// The connection can end between the answer and its use.
			signal.throwIfAborted();
			store(items);
			if (missing.delete(list.name) && missing.size === 0) {
				onLoaded();
				log.info("Home Assistant loaded", {
					...home.counts(),
					inputs: home.inputs().length,
				});
			}
		});
	}

	const refreshRooms = refresher(lists.rooms, home.setRooms);
	const refreshDevices = refresher(lists.devices, home.setDevices);
	const refreshEntities = refresher(lists.entities, home.setEntities);
	const loadStates = refresher(lists.states, (items) => {
		// Merged first: an old state must never be displayed, even briefly.
		const states = new Map(items.map((state) => [state.entityId, state]));
		for (const [entityId, state] of changesDuringLoad ?? []) {
			if (state) states.set(entityId, state);
			else states.delete(entityId);
		}
		home.setStates([...states.values()]);
		changesDuringLoad = null;
	});

	function onStateChanged(event: unknown): void {
		const change = parseStateChange(event);
		if (!change.success) {
			// An entity can send the same malformed state every second.
			const reason = z.prettifyError(change.error);
			if (reportedStates.has(reason)) return;
			reportedStates.add(reason);
			log.error("Malformed Home Assistant state ignored", reason);
			return;
		}
		const { entityId, state } = change.data;
		changesDuringLoad?.set(entityId, state);
		if (state) home.setState(state);
		else home.removeState(entityId);
	}

	const follow = (eventType: string, onEvent: (event: unknown) => void) =>
		answerWithin(
			connection.subscribeEvents((event) => {
				if (!signal.aborted) onEvent(event);
			}, eventType),
			timings.answerTimeoutMs,
			signal,
		);

	// Following comes first, so that no change falls between the two.
	await Promise.all([
		follow("state_changed", onStateChanged),
		follow("area_registry_updated", refreshRooms),
		follow("device_registry_updated", refreshDevices),
		follow("entity_registry_updated", refreshEntities),
	]);
	refreshRooms();
	refreshDevices();
	refreshEntities();
	loadStates();
}

/**
 * Returns a function that asks for a list to be loaded. Close requests share one
 * load, and a request made during a load always starts another one.
 */
function createRefresher(
	{ log, timings, signal }: Options,
	list: string,
	load: () => Promise<void>,
): () => void {
	let isRequested = false;
	let isRunning = false;
	let failures = 0;
	let lastFailure = "";

	async function run(): Promise<void> {
		isRunning = true;
		while (isRequested && !signal.aborted) {
			try {
				await sleep(
					failures === 0
						? timings.coalesceMs
						: waitBeforeRetry(failures, timings.retryMinMs, timings.retryMaxMs),
					undefined,
					{ signal },
				);
				isRequested = false;
				await load();
				failures = 0;
				lastFailure = "";
			} catch (error) {
				if (signal.aborted) break;
				isRequested = true;
				failures += 1;
				if (String(error) !== lastFailure) {
					log.error("Home Assistant list not loaded, retrying", error, {
						list,
					});
				}
				lastFailure = String(error);
			}
		}
		isRunning = false;
	}

	return () => {
		isRequested = true;
		if (!isRunning) void run();
	};
}
