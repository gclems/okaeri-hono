import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LiveMessage } from "#shared/live-messages.ts";
import { followServer, type Link } from "./live-stream.ts";

class FakeSource extends EventTarget {
	isClosed = false;
	close(): void {
		this.isClosed = true;
	}
	say(message: unknown): void {
		const data =
			typeof message === "string" ? message : JSON.stringify(message);
		this.dispatchEvent(new MessageEvent("message", { data }));
	}
	beat(): void {
		this.dispatchEvent(new MessageEvent("heartbeat", { data: "{}" }));
	}
	fail(): void {
		this.dispatchEvent(new Event("error"));
	}
}

const snapshot: LiveMessage = {
	type: "snapshot",
	buildId: "build-1",
	home: { connected: true, rooms: [], devices: [] },
	sun: [],
	network: { isConfigured: false, rate: null },
};
const status: LiveMessage = { type: "home-assistant.status", connected: false };

let sources: FakeSource[];
let links: Link[];
let messages: LiveMessage[];
const isReloading = vi.fn(() => false);

beforeEach(() => {
	vi.useFakeTimers();
	isReloading.mockReset().mockReturnValue(false);
	sources = [];
	links = [];
	messages = [];
});

afterEach(() => vi.useRealTimers());

const start = () =>
	followServer({
		openSource: () => {
			const source = new FakeSource();
			sources.push(source);
			return source;
		},
		isReloading,
		onMessage: (message) => messages.push(message),
		onLink: (link) => links.push(link),
	});

function current(): FakeSource {
	const source = sources.at(-1);
	if (!source) throw new Error("Nothing is open");
	return source;
}

const openCount = () => sources.filter(({ isClosed }) => !isClosed).length;

it("passes messages on, and stays open as long as it hears something", () => {
	start();
	current().say(snapshot);
	current().say(status);
	for (let index = 0; index < 20; index += 1) {
		vi.advanceTimersByTime(15_000);
		current().beat();
	}
	expect(messages).toEqual([snapshot, status]);
	expect(links).toEqual(["open"]);
	expect(sources).toHaveLength(1);
});

it("F4: comes back after a cut, and takes the new snapshot", () => {
	start();
	current().say(snapshot);
	current().fail();
	expect(links).toEqual(["open", "lost"]);
	expect(openCount()).toBe(0);
	vi.advanceTimersByTime(1_000);
	// Connected is not enough: only the snapshot makes the screen current.
	expect(links).toEqual(["open", "lost"]);
	current().say(snapshot);
	expect(links).toEqual(["open", "lost", "open"]);
	expect(messages).toHaveLength(2);
});

it("retries less and less often, and never gives up", () => {
	start();
	const waits: number[] = [];
	for (let attempt = 0; attempt < 7; attempt += 1) {
		const before = sources.length;
		const startedAt = Date.now();
		current().fail();
		while (sources.length === before) vi.advanceTimersByTime(500);
		waits.push(Date.now() - startedAt);
	}
	expect(waits).toEqual([1_000, 2_000, 4_000, 8_000, 15_000, 15_000, 15_000]);

	// A stream that lasts brings the short delay back.
	current().say(snapshot);
	current().beat();
	current().fail();
	vi.advanceTimersByTime(1_000);
	expect(openCount()).toBe(1);
});

it("gives up on a silent stream", () => {
	start();
	current().say(snapshot);
	vi.advanceTimersByTime(34_999);
	expect(links).toEqual(["open"]);
	vi.advanceTimersByTime(1);
	expect(links).toEqual(["open", "lost"]);
	expect(openCount()).toBe(0);
	vi.advanceTimersByTime(1_000);
	expect(openCount()).toBe(1);
});

it("gives up on a server that never answers", () => {
	start();
	vi.advanceTimersByTime(10_000);
	expect(links).toEqual(["lost"]);
	vi.advanceTimersByTime(1_000);
	expect(sources).toHaveLength(2);
});

it("starts again at once when the device wakes up", () => {
	const stream = start();
	current().say(snapshot);
	// Timers do not run during a sleep, but the clock does.
	vi.setSystemTime(Date.now() + 3_600_000);
	stream.wake();
	stream.wake();
	expect(sources).toHaveLength(2);
	expect(openCount()).toBe(1);
	expect(links).toEqual(["open", "lost"]);
	sources[0]?.say(status);
	expect(messages).toEqual([snapshot]);
	current().say(snapshot);
	expect(links).toEqual(["open", "lost", "open"]);
});

it("does not wait for the next attempt when the device wakes up", () => {
	const stream = start();
	current().fail();
	stream.wake();
	expect(openCount()).toBe(1);
	// The planned attempt is cancelled.
	vi.advanceTimersByTime(5_000);
	expect(sources).toHaveLength(2);
});

it("says nothing after a short absence", () => {
	const stream = start();
	current().say(snapshot);
	vi.advanceTimersByTime(5_000);
	stream.wake();
	current().say(snapshot);
	expect(links).toEqual(["open", "open"]);
});

it.each([
	"{",
	{ type: "device.updated", device: { type: "toaster", id: "a" } },
	{ type: "something.else" },
])("asks for a new snapshot after the unreadable message %j", (message) => {
	const silence = vi.spyOn(console, "error").mockImplementation(() => {});
	start();
	current().say(snapshot);
	current().say(message);
	expect(messages).toEqual([snapshot]);
	expect(links).toEqual(["open", "lost"]);
	vi.advanceTimersByTime(1_000);
	expect(openCount()).toBe(1);
	silence.mockRestore();
});

it("ends before a reload, even if another build speaks differently", () => {
	isReloading.mockReturnValue(true);
	start();
	current().say({ type: "snapshot", buildId: "build-2", home: "changed" });
	expect(isReloading).toHaveBeenCalledWith("build-2");
	expect(messages).toEqual([]);
	expect(openCount()).toBe(0);
	vi.advanceTimersByTime(60_000);
	expect(sources).toHaveLength(1);
});

it("stops for good", () => {
	const stream = start();
	stream.stop();
	vi.advanceTimersByTime(60_000);
	expect(sources).toHaveLength(1);
	expect(openCount()).toBe(0);
});
