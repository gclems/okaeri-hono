import { isDeepStrictEqual } from "node:util";
import { SqliteError } from "better-sqlite3";
import type { JournalChange } from "#shared/live-messages.ts";
import type { EntityState, HomeState } from "../home/home-state.ts";
import type { Log } from "../lib/log.ts";
import { everyParisDay } from "../lib/paris-clock.ts";
import { waitBeforeRetry } from "../lib/retry.ts";
import type { JournalStore } from "./journal-store.ts";

/** Closer changes of one entity make one event, such as a dimming lamp. */
const MERGE_MS = 2_000;
const DAYS_KEPT = 7;
const DAY_MS = 86_400_000;
const PURGE_HOUR = 3;
/** More than that between two purges, and the clock has been set again. */
const MAX_DRIFT_MS = 60_000;
/** Above it, only the last state of each entity waits for the database. */
const MAX_PENDING = 2_000;

export const defaultTimings = {
	/** Changes come in bursts: one transaction serves them all. */
	batchMs: 250,
	retryMinMs: 1_000,
	retryMaxMs: 60_000,
};

export type JournalOptions = {
	home: Pick<HomeState, "subscribeToJournal">;
	store: JournalStore;
	log: Log;
	now?: () => Date;
	/** Milliseconds that no change of clock affects. */
	elapsed?: () => number;
	timings?: typeof defaultTimings;
};

export type Journal = {
	read: JournalStore["read"];
	/** Told once per batch. Returns a function that stops the listener. */
	subscribe: (listener: (change: JournalChange) => void) => () => void;
	/** Saves what is pending. To be called before the database closes. */
	stop: () => void;
};

type State = Pick<EntityState, "value" | "attributes">;
type Observation = EntityState & { at: string; tick: number };

/** What the next change of an entity is compared to. */
type Known = {
	state: State;
	/** The event of this state, while a closer change can still replace it. */
	event: { id: number; tick: number; before: State | null } | null;
};

/**
 * Keeps the changes of the home for 7 days. Only notes them when they come, and
 * writes them later: neither screens nor commands wait for the database (C7).
 */
export function startJournal({
	home,
	store,
	log,
	now = () => new Date(),
	elapsed = () => performance.now(),
	timings = defaultTimings,
}: JournalOptions): Journal {
	const listeners = new Set<(change: JournalChange) => void>();
	/** Last state received of each entity, recorded or still pending. */
	const received = new Map<string, State>();
	/** Last state recorded. Remains after a purge, which changes nothing. */
	const known = new Map<string, Known>();
	let pending: Observation[] = [];

	function observe(states: EntityState[]): void {
		const at = now().toISOString();
		const tick = elapsed();
		for (const { entityId, ...state } of states) {
			const last = received.get(entityId);
			if (last && isDeepStrictEqual(last, state)) continue;
			received.set(entityId, state);
			pending.push({ entityId, ...state, at, tick });
		}
		if (pending.length > MAX_PENDING) {
			const latest = new Map<string, Observation>();
			for (const item of pending) {
				// Otherwise, it would keep its first place: the order follows the dates.
				latest.delete(item.entityId);
				latest.set(item.entityId, item);
			}
			pending = [...latest.values()];
		}
		if (pending.length > 0) schedule(timings.batchMs);
	}

	function findKnown(entityId: string): Known | null {
		const found = known.get(entityId);
		if (found) return found;
		const event = store.latest(entityId);
		// Written before this start: nothing tells how long ago, except the clock.
		return event && { state: event, event: null };
	}

	/** Returns what is now known, or null when there is nothing to record. */
	function record(observation: Observation, last: Known | null): Known | null {
		const { entityId, at, tick, ...state } = observation;
		if (last && changedKeys(last.state, state).length === 0) return null;

		const replaced =
			last?.event && tick - last.event.tick < MERGE_MS ? last.event : null;
		const before = replaced ? replaced.before : (last?.state ?? null);
		const changes = changedKeys(before, state);
		if (replaced) store.remove(replaced.id);
		// Back to where it was: that was only a transition.
		if (before && changes.length === 0) return { state: before, event: null };
		const id = store.add({ entityId, ...state, changes, at });
		return { state, event: { id, tick, before } };
	}

	/** One transaction for all that is pending. Returns whether it wrote. */
	function write(): boolean {
		const recorded = new Map<string, Known>();
		store.transaction(() => {
			for (const observation of pending) {
				const { entityId } = observation;
				const last = recorded.get(entityId) ?? findKnown(entityId);
				const next = record(observation, last);
				if (next) recorded.set(entityId, next);
			}
		});
		// Only now is it certain.
		for (const [entityId, next] of recorded) known.set(entityId, next);
		pending = [];
		return recorded.size > 0;
	}

	let isPurgeDue = true;
	let clock = { time: now().getTime(), tick: elapsed() };

	/** Whether the clock has moved as time did since the last call. */
	function isClockSteady(): boolean {
		const last = clock;
		clock = { time: now().getTime(), tick: elapsed() };
		const drift = clock.time - last.time - (clock.tick - last.tick);
		return Math.abs(drift) < MAX_DRIFT_MS;
	}

	function purge(): void {
		const to = now();
		store.purge({ from: new Date(to.getTime() - DAYS_KEPT * DAY_MS), to });
		isPurgeDue = false;
	}

	const reported = new Set<string>();

	/** Says each failure once, until all works again. */
	function attempt(action: () => void): boolean {
		try {
			action();
			return true;
		} catch (error) {
			const reason = describe(error);
			if (!reported.has(reason)) log.error("Journal not saved", reason);
			reported.add(reason);
			return false;
		}
	}

	let failures = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	/** Does not shorten a wait: after a failure, changes must not insist. */
	function schedule(delayMs: number): void {
		timer ??= setTimeout(run, delayMs);
	}

	function run(): void {
		clearTimeout(timer);
		timer = undefined;
		let hasWritten = false;
		// First, because it can make room on a full disk.
		const isPurged = !isPurgeDue || attempt(purge);
		const isSaved =
			pending.length === 0 ||
			attempt(() => {
				hasWritten = write();
			});
		if (isPurged && isSaved) {
			if (failures > 0) log.info("Journal saved again");
			failures = 0;
			reported.clear();
		} else {
			failures += 1;
			const { retryMinMs, retryMaxMs } = timings;
			schedule(waitBeforeRetry(failures, retryMinMs, retryMaxMs));
		}
		if (!hasWritten) return;
		for (const listener of listeners) listener({ type: "journal.updated" });
	}

	run();
	const unsubscribe = home.subscribeToJournal(observe);
	const stopDays = everyParisDay({ hour: PURGE_HOUR, now }, () => {
		// Tomorrow, if the clock has just been set: it could be wrong.
		if (!isClockSteady()) return;
		isPurgeDue = true;
		schedule(0);
	});

	return {
		read: (page) => {
			try {
				return store.read(page);
			} catch (error) {
				throw new Error(`Journal not read: ${describe(error)}`);
			}
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		stop: () => {
			unsubscribe();
			stopDays();
			run();
			clearTimeout(timer);
		},
	};
}

/**
 * "value", then the attributes that differ. An absent attribute is the same as an
 * empty one. Without a state to compare to, everything is new.
 */
function changedKeys(
	before: State | null,
	{ value, attributes }: State,
): string[] {
	if (!before) return ["value", ...Object.keys(attributes)];
	const names = new Set([
		...Object.keys(before.attributes),
		...Object.keys(attributes),
	]);
	const isChanged = (name: string) =>
		!isDeepStrictEqual(
			before.attributes[name] ?? null,
			attributes[name] ?? null,
		);
	return [
		...(before.value === value ? [] : ["value"]),
		...[...names].filter(isChanged),
	];
}

/**
 * Why the database failed, without what was to be written: a place, or who opened
 * the door, never reaches the logs. Other errors could quote it.
 */
function describe(error: unknown): string {
	if (error instanceof SqliteError) return `${error.message} (${error.code})`;
	return error instanceof Error ? error.name : "Unknown error";
}
