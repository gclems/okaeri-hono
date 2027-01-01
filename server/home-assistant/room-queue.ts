import type { RoomLightsCommand } from "../home/commands.ts";
import type { Call, Outcome } from "./commands.ts";

type Waiting = {
	command: RoomLightsCommand;
	timer: NodeJS.Timeout;
	answer: (outcome: Outcome) => void;
};

/**
 * Runs room scripts one at a time, because Home Assistant ignores a script that
 * is called while it runs (C2). Each request waits for a short time only, and a
 * newer one for the same room takes its place.
 */
export function createRoomQueue({
	call,
	waitMs,
	maxRunMs,
}: {
	call: (command: RoomLightsCommand) => Call;
	waitMs: number;
	/** Frees the queue if Home Assistant never answers. */
	maxRunMs: number;
}) {
	// A replaced request keeps its place: a Map keeps the order of its keys.
	const waiting = new Map<string, Waiting>();
	let isRunning = false;

	function take(roomId: string): Waiting | undefined {
		const request = waiting.get(roomId);
		clearTimeout(request?.timer);
		waiting.delete(roomId);
		return request;
	}

	async function run(): Promise<void> {
		if (isRunning) return;
		isRunning = true;
		while (true) {
			const [roomId] = waiting.keys();
			const next = roomId === undefined ? undefined : take(roomId);
			if (!next) break;
			const { outcome, finished } = call(next.command);
			void outcome.then(next.answer);
			// A late answer still counts: until then, the script may be running.
			await new Promise<void>((resolve) => {
				const timer = setTimeout(resolve, maxRunMs);
				void finished.then(() => {
					clearTimeout(timer);
					resolve();
				});
			});
		}
		isRunning = false;
	}

	return {
		request(command: RoomLightsCommand): Promise<Outcome> {
			const { roomId } = command;
			const replaced = waiting.get(roomId);
			clearTimeout(replaced?.timer);
			return new Promise((resolve) => {
				waiting.set(roomId, {
					command,
					// Both callers learn what became of the last wish for this room.
					answer: (outcome) => {
						replaced?.answer(outcome);
						resolve(outcome);
					},
					timer: setTimeout(() => take(roomId)?.answer("busy"), waitMs),
				});
				void run();
			});
		},
		/** Home Assistant is gone: nothing may be sent when it comes back. */
		clear(): void {
			for (const roomId of [...waiting.keys()]) {
				take(roomId)?.answer("disconnected");
			}
		},
	};
}
