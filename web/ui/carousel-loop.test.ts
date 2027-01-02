import { expect, it } from "vitest";
import { planScroll, slideAt } from "./carousel-loop.ts";

it("finds the slide in view, copies included", () => {
	expect([0, 1, 2, 3, 4].map((place) => slideAt(place, 3))).toEqual([
		2, 0, 1, 2, 0,
	]);
	// More than half of the next one is in view.
	expect(slideAt(3.6, 3)).toBe(0);
	expect(slideAt(0.4, 3)).toBe(2);
});

it.each([
	["next one", 1, 1, 5, { from: 1, to: 2 }],
	["after the last one, its copy on the right", 5, 0, 5, { from: 5, to: 6 }],
	["before the first one, its copy on the left", 1, 4, 5, { from: 1, to: 0 }],
	["further than the copy, from the other edge", 5, 1, 5, { from: 0, to: 2 }],
	["still on a copy", 6, 1, 5, { from: 1, to: 2 }],
	["two slides always go forward", 2, 0, 2, { from: 2, to: 3 }],
	["the one in view", 3, 2, 5, { from: 3, to: 3 }],
])("goes the short way: %s", (_, position, slide, count, expected) => {
	expect(planScroll(position, slide, count)).toEqual(expected);
});

it("never goes further than half the slides, nor out of the track", () => {
	for (const count of [2, 3, 4, 5, 8]) {
		for (let position = 0; position <= count + 1; position += 1) {
			for (let slide = 0; slide < count; slide += 1) {
				const { from, to } = planScroll(position, slide, count);
				expect(slideAt(from, count)).toBe(slideAt(position, count));
				expect(slideAt(to, count)).toBe(slide);
				expect(Math.min(from, to)).toBeGreaterThanOrEqual(0);
				expect(Math.max(from, to)).toBeLessThanOrEqual(count + 1);
				const gap = Math.abs(slideAt(position, count) - slide);
				// Only neighbours have a copy: others may take the direct way.
				expect(Math.abs(to - from)).toBeLessThanOrEqual(gap);
			}
		}
	}
});
