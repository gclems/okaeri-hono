import { expect, it } from "vitest";
import { roll, type Shown, toSlots } from "./rolling.ts";

/** Each place of the second text, with what it held in the first one. */
const changes = (before: string, after: string) => {
	const old = new Map(toSlots(before).map(({ key, text }) => [key, text]));
	return toSlots(after).map(({ key, text }) => [old.get(key) ?? null, text]);
};

it("cuts a number into digits and what stands between them", () => {
	expect(toSlots("-12,5")).toMatchObject([
		{ text: "-", isDigit: false },
		{ text: "1", isDigit: true },
		{ text: "2", isDigit: true },
		{ text: ",", isDigit: false },
		{ text: "5", isDigit: true },
	]);
	expect(toSlots("")).toEqual([]);
});

it.each([
	"21,4",
	"-5",
	"12\u202f345",
	"1\u00a0h\u00a005",
	"08:05",
	"1 234 567",
])("gives each place of %j its own key, and loses nothing", (text) => {
	const slots = toSlots(text);
	expect(new Set(slots.map(({ key }) => key)).size).toBe(slots.length);
	expect(slots.map((slot) => slot.text).join("")).toBe(text);
});

it.each([
	[
		"9",
		"10",
		[
			[null, "1"],
			["9", "0"],
		],
	],
	[
		"99",
		"100",
		[
			[null, "1"],
			["9", "0"],
			["9", "0"],
		],
	],
	[
		"100",
		"99",
		[
			["0", "9"],
			["0", "9"],
		],
	],
	[
		"9,9",
		"10,0",
		[
			[null, "1"],
			["9", "0"],
			[",", ","],
			["9", "0"],
		],
	],
	[
		"-9",
		"-10",
		[
			["-", "-"],
			[null, "1"],
			["9", "0"],
		],
	],
	[
		"1",
		"-1",
		[
			[null, "-"],
			["1", "1"],
		],
	],
	// A thousand brings its narrow space.
	[
		"999",
		"1\u202f000",
		[
			[null, "1"],
			[null, "\u202f"],
			["9", "0"],
			["9", "0"],
			["9", "0"],
		],
	],
	// The last minutes of a charge: minutes stay minutes.
	[
		"1\u00a0h\u00a000",
		"59\u00a0min",
		[
			["0", "5"],
			["0", "9"],
			[null, "\u00a0min"],
		],
	],
	[
		"08:59",
		"09:00",
		[
			["0", "0"],
			["8", "9"],
			[":", ":"],
			["5", "0"],
			["9", "0"],
		],
	],
])("from %j to %j, each digit keeps its place", (before, after, expected) => {
	expect(changes(before, after)).toEqual(expected);
});

it("rolls up when the value grows, down when it drops", () => {
	const shown: Shown = { value: -5, text: "-5", direction: 1 };
	expect(roll(shown, -4, "-4")).toEqual({
		value: -4,
		text: "-4",
		direction: 1,
	});
	expect(roll(shown, -6, "-6").direction).toBe(-1);
});

it("does not move for a change that is not written", () => {
	const shown: Shown = { value: 21.37, text: "21,4", direction: -1 };
	expect(roll(shown, 21.41, "21,4")).toBe(shown);
});
