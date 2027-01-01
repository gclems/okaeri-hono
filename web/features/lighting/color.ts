import type { LightBulb } from "#shared/devices.ts";

/** Hue from 0 to 360, saturation and brightness from 0 to 100. */
export type Hsb = { hue: number; saturation: number; brightness: number };
type Rgb = [red: number, green: number, blue: number];

/** Home Assistant ignores a brightness of 0, which would change nothing. */
const MIN_BRIGHTNESS = 1;

const clamp = (value: number, min: number, max: number) =>
	Math.min(max, Math.max(min, value));

/** The color of a bulb at full brightness, and its brightness on its own. */
export function toHsb({ color, brightness }: LightBulb["light"]): Hsb {
	const [red = 255, green = 255, blue = 255] = (color?.match(/\d+/g) ?? []).map(
		Number,
	);
	const max = Math.max(red, green, blue);
	const range = max - Math.min(red, green, blue);
	let sector = 0;
	if (range > 0) {
		if (max === red) sector = ((green - blue) / range + 6) % 6;
		else if (max === green) sector = (blue - red) / range + 2;
		else sector = (red - green) / range + 4;
	}
	return {
		hue: sector * 60,
		saturation: max === 0 ? 0 : (range / max) * 100,
		brightness: clamp((brightness ?? 1) * 100, MIN_BRIGHTNESS, 100),
	};
}

/** At full brightness: the one of the bulb is sent on its own. */
export function toRgb({ hue, saturation }: Omit<Hsb, "brightness">): Rgb {
	const component = (offset: number) => {
		const sector = (offset + hue / 60) % 6;
		const distance = clamp(Math.min(sector, 4 - sector), 0, 1);
		return Math.round(255 * (1 - (saturation / 100) * distance));
	};
	return [component(5), component(3), component(1)];
}

/** Only what differs, so that a dimmed white bulb does not become a colored one. */
export function findChange(
	before: Hsb,
	after: Hsb,
): { color?: Rgb; brightnessPercent?: number } | null {
	const hasColor =
		before.hue !== after.hue || before.saturation !== after.saturation;
	const brightnessPercent = Math.round(after.brightness);
	const hasBrightness = Math.round(before.brightness) !== brightnessPercent;
	if (!hasColor && !hasBrightness) return null;
	return {
		...(hasColor && { color: toRgb(after) }),
		...(hasBrightness && { brightnessPercent }),
	};
}

/** Position in a square, from 0 to 1 in both directions, from the top left. */
export type Point = { x: number; y: number };

/** Red is on the right, and the hue grows clockwise. */
export function hueAt({ x, y }: Point): number {
	const degrees = (Math.atan2(y - 0.5, x - 0.5) * 180) / Math.PI;
	return Math.round(degrees + 360) % 360;
}

export function pointOfHue(hue: number, radius: number): Point {
	const angle = (hue * Math.PI) / 180;
	return {
		x: 0.5 + radius * Math.cos(angle),
		y: 0.5 + radius * Math.sin(angle),
	};
}

/** White on the left, dark at the bottom. */
export const shadeAt = ({ x, y }: Point): Omit<Hsb, "hue"> => ({
	saturation: Math.round(clamp(x, 0, 1) * 100),
	brightness: brightnessAt(1 - y),
});

export const brightnessAt = (ratio: number): number =>
	clamp(Math.round(ratio * 100), MIN_BRIGHTNESS, 100);
