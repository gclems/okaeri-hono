import { expect, it } from "vitest";
import { formatDuration, formatNumber } from "./format.ts";

it("writes numbers in French", () => {
	expect(formatNumber(12345)).toBe("12\u202f345");
	expect(formatNumber(8167.493, 1)).toBe("8\u202f167,5");
	expect(formatNumber(21, 1)).toBe("21,0");
	expect(formatNumber(-4.96, 1)).toBe("-5,0");
	expect(formatNumber(-0.04, 1)).toBe("0,0");
});

it.each([
	[0, "0 min"],
	[45, "45 min"],
	[59.6, "1 h 00"],
	[125, "2 h 05"],
	[1500, "25 h 00"],
])("writes %s minutes as %s", (minutes, text) => {
	expect(formatDuration(minutes).replaceAll("\u00a0", " ")).toBe(text);
});
