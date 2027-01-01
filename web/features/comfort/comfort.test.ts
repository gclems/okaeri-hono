import { expect, it } from "vitest";
import { findDiscomfort } from "./comfort.ts";

it.each([
	[26, "hot"],
	[25.9, null],
	[17.1, null],
	[17, "cold"],
	[-3, "cold"],
])("at %s °C, warns: %s", (value, expected) => {
	expect(findDiscomfort({ value, unit: "°C" })).toBe(expected);
});

it("C8: does not take an unknown temperature for a cold one", () => {
	expect(findDiscomfort(null)).toBeNull();
});
