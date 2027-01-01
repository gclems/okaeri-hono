import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RoomLightsCommand } from "../../../server/home/commands.ts";
import type { Outcome } from "../../../server/home-assistant/commands.ts";
import { createRoomQueue } from "../../../server/home-assistant/room-queue.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function createQueue() {
	const sent: string[] = [];
	const answers: {
		answer: (outcome: Outcome) => void;
		finish: () => void;
	}[] = [];
	const queue = createRoomQueue({
		waitMs: 10_000,
		maxRunMs: 60_000,
		call: ({ roomId, state }: RoomLightsCommand) => {
			sent.push(`${roomId} ${state}`);
			const outcome = Promise.withResolvers<Outcome>();
			const finished = Promise.withResolvers<void>();
			answers.push({ answer: outcome.resolve, finish: finished.resolve });
			return { outcome: outcome.promise, finished: finished.promise };
		},
	});
	const outcomes: Record<string, Outcome> = {};
	return {
		sent,
		outcomes,
		clear: queue.clear,
		ask(roomId: string, state: "on" | "off", name = roomId): void {
			void queue
				.request({ type: "room_lights", roomId, state })
				.then((outcome) => {
					outcomes[name] = outcome;
				});
		},
		/** Answers the script that runs. */
		async finish(outcome: Outcome = "accepted"): Promise<void> {
			const last = answers.at(-1);
			last?.answer(outcome);
			last?.finish();
			await vi.advanceTimersByTimeAsync(0);
		},
		answerOnly: (outcome: Outcome) => answers.at(-1)?.answer(outcome),
	};
}

it("C2: runs one script at a time, in order", async () => {
	const { ask, sent, finish, outcomes } = createQueue();
	ask("salon", "on");
	ask("bureau", "off");
	ask("cave", "off");
	expect(sent).toEqual(["salon on"]);
	await finish();
	expect(sent).toEqual(["salon on", "bureau off"]);
	await finish("refused");
	await finish();
	expect(outcomes).toEqual({
		salon: "accepted",
		bureau: "refused",
		cave: "accepted",
	});
});

it("C2: keeps the last wish for a room, and tells both callers", async () => {
	const { ask, sent, finish, outcomes } = createQueue();
	ask("salon", "on");
	ask("bureau", "on", "first");
	ask("cave", "off");
	ask("bureau", "off", "second");
	await finish();
	await finish("refused");
	await finish();
	expect(sent).toEqual(["salon on", "bureau off", "cave off"]);
	expect(outcomes).toMatchObject({ first: "refused", second: "refused" });
});

it("C2: a new wish for the room that runs waits for its turn", async () => {
	const { ask, sent, finish } = createQueue();
	ask("salon", "on");
	ask("salon", "off");
	expect(sent).toEqual(["salon on"]);
	await finish();
	expect(sent).toEqual(["salon on", "salon off"]);
});

it("C2: gives up a request after 10 seconds, without sending it", async () => {
	const { ask, sent, finish, outcomes } = createQueue();
	ask("salon", "on");
	ask("bureau", "off");
	await vi.advanceTimersByTimeAsync(9_999);
	expect(outcomes).toEqual({});
	await vi.advanceTimersByTimeAsync(1);
	expect(outcomes).toEqual({ bureau: "busy" });
	await finish();
	expect(sent).toEqual(["salon on"]);
});

it("F10: forgets what waits when Home Assistant goes away", async () => {
	const { ask, sent, clear, finish, outcomes } = createQueue();
	ask("salon", "on");
	ask("bureau", "off", "first");
	ask("bureau", "on", "second");
	clear();
	await finish("unconfirmed");
	expect(outcomes).toEqual({
		salon: "unconfirmed",
		first: "disconnected",
		second: "disconnected",
	});
	await vi.advanceTimersByTimeAsync(120_000);
	expect(sent).toEqual(["salon on"]);
	ask("cave", "on");
	expect(sent).toEqual(["salon on", "cave on"]);
});

it("holds the next script until an unconfirmed one has ended", async () => {
	const { ask, sent, answerOnly, finish, outcomes } = createQueue();
	ask("salon", "on");
	await vi.advanceTimersByTimeAsync(5_000);
	ask("bureau", "on");
	await vi.advanceTimersByTimeAsync(5_000);
	answerOnly("unconfirmed");
	await vi.advanceTimersByTimeAsync(0);
	expect(outcomes).toEqual({ salon: "unconfirmed" });
	// Home Assistant would ignore it.
	expect(sent).toEqual(["salon on"]);
	await finish();
	expect(sent).toEqual(["salon on", "bureau on"]);
});

it("does not wait forever for a script that never answers", async () => {
	const { ask, sent } = createQueue();
	ask("salon", "on");
	await vi.advanceTimersByTimeAsync(55_000);
	ask("bureau", "on");
	await vi.advanceTimersByTimeAsync(5_000);
	expect(sent).toEqual(["salon on", "bureau on"]);
});
