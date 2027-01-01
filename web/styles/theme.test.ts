import { afterEach, expect, it, vi } from "vitest";
import page from "../index.html?raw";
import { followTheme, themeAt } from "./theme.ts";

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

// Paris is one hour ahead of UTC in winter, and two in summer.
const cases = [
	["2027-01-15T05:59:59Z", "night"],
	["2027-01-15T06:00:00Z", "day"],
	["2027-01-15T17:59:59Z", "day"],
	["2027-01-15T18:00:00Z", "night"],
	["2027-01-15T23:00:00Z", "night"],
	["2027-07-15T05:00:00Z", "day"],
	["2027-07-15T17:00:00Z", "night"],
] as const;

it.each(cases)("at %s, it is %s in Paris", (date, theme) => {
	expect(themeAt(new Date(date))).toBe(theme);
});

it.each(cases)("at %s, the page opens with the %s theme", (date, theme) => {
	vi.useFakeTimers({ now: new Date(date) });
	const script = page.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";
	const dataset: { theme?: string } = {};
	vi.stubGlobal("document", { documentElement: { dataset } });
	new Function(script)();
	expect(dataset.theme).toBe(theme);
});

it("switches while the page is open, and only then", () => {
	vi.useFakeTimers({ now: new Date("2027-01-15T17:59:00Z") });
	const apply = vi.fn();
	const stop = followTheme(apply);
	expect(apply.mock.calls).toEqual([["day"]]);
	vi.advanceTimersByTime(70_000);
	expect(apply.mock.calls).toEqual([["day"], ["night"]]);
	stop();
	vi.advanceTimersByTime(24 * 3_600_000);
	expect(apply).toHaveBeenCalledTimes(2);
});
