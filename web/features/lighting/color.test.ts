import { expect, it } from "vitest";
import {
	brightnessAt,
	findChange,
	hueAt,
	pointOfHue,
	shadeAt,
	toHsb,
	toRgb,
} from "./color.ts";

const light = (color: string | null, brightness: number | null = 0.5) => ({
	entityId: "light.a",
	isOn: true,
	color,
	brightness,
	supportsColor: true,
});

it.each([
	["rgb(255, 0, 0)", 0, 100],
	["rgb(255, 255, 0)", 60, 100],
	["rgb(0, 255, 0)", 120, 100],
	["rgb(0, 255, 255)", 180, 100],
	["rgb(0, 0, 255)", 240, 100],
	["rgb(255, 0, 255)", 300, 100],
	["rgb(255, 128, 128)", 0, 49.8],
	["rgb(255, 255, 255)", 0, 0],
	[null, 0, 0],
])("reads %s", (color, hue, saturation) => {
	const hsb = toHsb(light(color));
	expect(hsb.hue).toBe(hue);
	expect(hsb.saturation).toBeCloseTo(saturation, 1);
	expect(hsb.brightness).toBe(50);
});

it("finds the same color again, all around the wheel", () => {
	for (let hue = 0; hue < 360; hue += 1) {
		for (const saturation of [0, 30, 75, 100]) {
			const rgb = toRgb({ hue, saturation });
			expect(Math.max(...rgb)).toBe(255);
			const again = toRgb(toHsb(light(`rgb(${rgb.join(", ")})`)));
			expect(again).toEqual(rgb);
		}
	}
});

it("reads a dark color, or none at all", () => {
	expect(toHsb(light("rgb(0, 0, 0)")).saturation).toBe(0);
	expect(toHsb(light("rgb(100, 0, 0)", null))).toEqual({
		hue: 0,
		saturation: 100,
		brightness: 100,
	});
	expect(toHsb(light(null, 0)).brightness).toBe(1);
});

it("sends only what changes", () => {
	const before = { hue: 10, saturation: 50, brightness: 40.4 };
	expect(findChange(before, { ...before, brightness: 40 })).toBeNull();
	expect(findChange(before, { ...before, brightness: 70 })).toEqual({
		brightnessPercent: 70,
	});
	expect(findChange(before, { ...before, hue: 120 })).toEqual({
		color: [128, 255, 128],
	});
	expect(
		findChange(before, { hue: 0, saturation: 100, brightness: 1 }),
	).toEqual({ color: [255, 0, 0], brightnessPercent: 1 });
});

it.each([
	[{ x: 1, y: 0.5 }, 0],
	[{ x: 0.5, y: 1 }, 90],
	[{ x: 0, y: 0.5 }, 180],
	[{ x: 0.5, y: 0 }, 270],
	// Just above red: 360 is not a hue.
	[{ x: 1, y: 0.4999 }, 0],
])("finds the hue under %j", (point, hue) => {
	expect(hueAt(point)).toBe(hue);
	expect(hueAt(pointOfHue(hue, 0.4))).toBe(hue);
});

it("stays within bounds when the finger leaves the square", () => {
	expect(shadeAt({ x: 0.25, y: 0.25 })).toEqual({
		saturation: 25,
		brightness: 75,
	});
	expect(shadeAt({ x: -1, y: 2 })).toEqual({ saturation: 0, brightness: 1 });
	expect(shadeAt({ x: 2, y: -1 })).toEqual({
		saturation: 100,
		brightness: 100,
	});
	expect(brightnessAt(0)).toBe(1);
});
