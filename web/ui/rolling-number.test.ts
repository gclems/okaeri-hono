import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Measure } from "./measure.tsx";
import { RollingNumber } from "./rolling-number.tsx";

const textOf = (html: string) => html.replace(/<[^>]*>/g, "");

it("writes the value once, and in one piece", () => {
	const html = renderToStaticMarkup(
		createElement(RollingNumber, { value: 1013.4, text: "1\u202f013,4" }),
	);
	expect(html).toContain(">1\u202f013,4<");
	expect(textOf(html)).toBe("1\u202f013,4");
	// The digits that move are only drawn, out of reach of screen readers.
	expect(html.indexOf("data-text")).toBeGreaterThan(
		html.indexOf("aria-hidden"),
	);
	expect(html.match(/data-text="[^"]*"/g)).toHaveLength(7);
});

it("is at rest when it appears", () => {
	const html = renderToStaticMarkup(
		createElement(RollingNumber, { value: 42, text: "42" }),
	);
	expect(html).not.toMatch(/opacity:0|width:0|translate|rotate/);
});

it("C8: an unknown measure is a dash, never a number that rolls", () => {
	const html = renderToStaticMarkup(
		createElement(Measure, { measurement: null, isRolling: true }),
	);
	expect(textOf(html)).toBe("–inconnu");
	expect(html).not.toContain("data-text");
});

it("rolls only where it is asked for", () => {
	const measurement = { value: 21, unit: "°C" };
	const still = renderToStaticMarkup(createElement(Measure, { measurement }));
	const rolling = renderToStaticMarkup(
		createElement(Measure, { measurement, isRolling: true }),
	);
	expect(still).not.toContain("data-text");
	expect(rolling).toContain("data-text");
	expect(textOf(rolling)).toBe(textOf(still));
});
