import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import type { CommandFailure } from "#shared/api.ts";
import type { Command } from "../home/commands.ts";
import type { Log } from "../lib/log.ts";
import type { Connection } from "./connection.ts";
import { createRoomQueue } from "./room-queue.ts";
import type { Timings } from "./timings.ts";

/** What became of a command sent to Home Assistant. */
export type Outcome =
	| "accepted"
	| Extract<
			CommandFailure,
			"refused" | "disconnected" | "unconfirmed" | "busy"
	  >;

/** A connection over which the whole home is loaded. */
export type Link = {
	connection: Connection;
	/** Aborted when the connection ends. */
	signal: AbortSignal;
	/** Ends a connection that no longer answers. */
	giveUp: (reason: Error) => void;
};

export type Call = {
	outcome: Promise<Outcome>;
	/** Once Home Assistant has answered, even too late, or can no longer do it. */
	finished: Promise<unknown>;
};

export type CommandSender = ReturnType<typeof createCommandSender>;

/**
 * Service call of each command. Services are written here in full, and never
 * come from a request: the lock has a single one (F9).
 */
function toServiceCall(command: Command) {
	const type = "call_service";
	switch (command.type) {
		case "room_lights":
			return {
				type,
				domain: "script",
				service: "synchronized_lights_toggle",
				service_data: { area: command.roomId, state: command.state },
			};
		case "bulb_power":
			return {
				type,
				domain: "light",
				service: command.state === "on" ? "turn_on" : "turn_off",
				target: { entity_id: command.entityId },
			};
		case "bulb_color":
			return {
				type,
				domain: "script",
				service: "light_set_color",
				service_data: {
					entity: command.entityId,
					color: command.color,
					brightness_pct: command.brightnessPercent,
				},
			};
		case "lock_door":
			return {
				type,
				domain: "lock",
				service: "lock",
				target: { entity_id: command.entityId },
			};
	}
}

/** Home Assistant names its refusals. The library gives a number of its own. */
const refusal = z.object({ code: z.string(), message: z.string() });

export function createCommandSender({
	log,
	timings,
}: {
	log: Log;
	timings: Timings;
}) {
	let link: Link | null = null;

	const isOpen = (candidate: Link | null): candidate is Link =>
		candidate !== null &&
		!candidate.signal.aborted &&
		candidate.connection.connected;

	/** Writes the command in this very tick, or never (F10). */
	function call(command: Command): Call {
		if (!isOpen(link)) {
			return {
				outcome: Promise.resolve("disconnected"),
				finished: Promise.resolve(),
			};
		}
		const { connection, signal, giveUp } = link;
		const answer = connection
			.sendMessagePromise(toServiceCall(command))
			.then((): Outcome => "accepted", toFailure(command));
		// Tells a slow Home Assistant from one that is gone.
		let isAlive = false;
		connection.ping().then(
			() => {
				isAlive = true;
			},
			() => {},
		);

		const patience = new AbortController();
		const lost = new Promise<Outcome>((resolve) => {
			signal.addEventListener("abort", () => resolve("unconfirmed"), {
				signal: patience.signal,
			});
		});
		const finished = Promise.race([answer, lost]);
		const late = sleep(timings.commandTimeoutMs, undefined, {
			signal: patience.signal,
		}).then(
			(): Outcome => {
				// The command may still be on its way: it must not arrive later.
				if (!isAlive) giveUp(new Error("Home Assistant stopped answering"));
				return "unconfirmed";
			},
			(): Outcome => "unconfirmed",
		);
		void finished.then(() => patience.abort());
		return { outcome: Promise.race([finished, late]), finished };
	}

	const toFailure =
		(command: Command) =>
		(error: unknown): Outcome => {
			const { data } = refusal.safeParse(error);
			if (!data) return "unconfirmed";
			log.error(
				"Home Assistant refused a command",
				`${data.message} (${data.code})`,
				{ command: command.type },
			);
			return "refused";
		};

	const rooms = createRoomQueue({
		call,
		waitMs: timings.scriptWaitMs,
		maxRunMs: timings.scriptMaxMs,
	});

	return {
		/** Commands go through this connection, until it ends. */
		open(opened: Link): void {
			link = opened;
			opened.signal.addEventListener("abort", () => {
				if (link === opened) link = null;
				rooms.clear();
			});
		},
		async send(command: Command): Promise<Outcome> {
			const isRoom = command.type === "room_lights";
			const outcome = await (isRoom && isOpen(link)
				? rooms.request(command)
				: call(command).outcome);
			if (outcome !== "accepted" && outcome !== "refused") {
				log.error("Command not confirmed", outcome, { command: command.type });
			}
			return outcome;
		},
	};
}
