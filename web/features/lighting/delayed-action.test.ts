import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createDelayedAction } from "./delayed-action.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function create() {
	const sent: string[] = [];
	const keyboard = createDelayedAction(600);
	const press = (key: string) => keyboard.schedule(() => sent.push(key));
	return { keyboard, press, sent };
}

it("sends once after the last key", () => {
	const { press, sent } = create();
	press("a");
	vi.advanceTimersByTime(500);
	press("b");
	vi.advanceTimersByTime(599);
	expect(sent).toEqual([]);
	vi.advanceTimersByTime(1_000);
	expect(sent).toEqual(["b"]);
});

it("sends at once, and only once, when the focus leaves", () => {
	const { keyboard, press, sent } = create();
	press("a");
	keyboard.flush();
	keyboard.flush();
	vi.advanceTimersByTime(1_000);
	expect(sent).toEqual(["a"]);
});

it("sends nothing when a pointer takes over, then takes the focus", () => {
	const { keyboard, press, sent } = create();
	press("a");
	keyboard.cancel();
	keyboard.flush();
	vi.advanceTimersByTime(1_000);
	expect(sent).toEqual([]);
});
