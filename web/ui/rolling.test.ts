import { expect, it } from "vitest";
import { roll, type Shown, show, toSlots } from "./rolling.ts";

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
	const shown = show(-5, "-5");
	expect(roll(shown, -4, "-4")).toMatchObject({ text: "-4", direction: 1 });
	expect(roll(shown, -6, "-6")).toMatchObject({ text: "-6", direction: -1 });
});

it("does not move for a change that is not written", () => {
	const shown = show(21.37, "21,4");
	expect(roll(shown, 21.41, "21,4")).toBe(shown);
});

/** Ids of what each text shows: its places, and what they hold. */
function idsAlong(texts: string[]): { places: number[]; held: number[] }[] {
	let shown = show(0, texts[0] ?? "");
	return texts.map((text, value) => {
		shown = roll(shown, value, text);
		return {
			places: shown.slots.map(({ id }) => id),
			held: shown.slots.map(({ textId }) => textId),
		};
	});
}

it.each([
	[["20", "21", "22", "20"]],
	[["20,1", "20,2", "20,3", "20,1"]],
	[["9", "10", "9", "10", "9"]],
	[["999", "1\u202f000", "999", "1\u202f000"]],
	[["1\u00a0h\u00a000", "59\u00a0min", "1\u00a0h\u00a000"]],
])("never brings back what has left: %j", (texts) => {
	const steps = idsAlong(texts);
	expect(steps.at(-1)).not.toEqual(steps[0]);
	for (const kind of ["places", "held"] as const) {
		const gone = new Set<number>();
		steps.forEach((step, index) => {
			expect(step[kind].filter((id) => gone.has(id))).toEqual([]);
			expect(new Set(step[kind]).size).toBe(step[kind].length);
			for (const id of steps[index - 1]?.[kind] ?? []) {
				if (!step[kind].includes(id)) gone.add(id);
			}
		});
	}
});

it("keeps what does not change", () => {
	const before = show(20, "20");
	const after = roll(before, 21, "21");
	expect(after.slots[0]).toEqual(before.slots[0]);
	expect(after.slots[1]?.id).toBe(before.slots[1]?.id);
	expect(after.slots[1]?.textId).not.toBe(before.slots[1]?.textId);
});

it("changes digits in place when nothing may move", () => {
	const before = show(20, "20");
	const after = roll(before, 35, "35", true);
	const idsOf = ({ slots }: Shown) =>
		slots.map(({ id, textId }) => [id, textId]);
	expect(after.slots.map(({ text }) => text)).toEqual(["3", "5"]);
	expect(idsOf(after)).toEqual(idsOf(before));
});
