import { defineDevice } from "./define-device.ts";
import { byDomain, only } from "./readers.ts";

/** Modes for which Home Assistant accepts, and converts, an RGB color. */
const COLOR_MODES = ["xy", "hs", "rgb", "rgbw", "rgbww"];

/** Shown for a bulb that gives its brightness but no color. */
const DEFAULT_COLOR = "rgb(254, 206, 66)";

/** Hue presents a whole room or zone as one more light: not a bulb to count. */
const GROUP_MODELS = ["Room", "Zone"];

export const hueLightBulb = defineDevice({
	matches: ({ manufacturer, model }) =>
		/philips|signify/.test(manufacturer?.toLowerCase() ?? "") &&
		!GROUP_MODELS.includes(model ?? ""),

	entities: { light: byDomain("light", only("brightness", "rgb_color")) },

	project: (device, { light }) => {
		// Hue also makes switches and sensors.
		if (!light) return null;
		const isOn = toIsOn(light.value);
		const brightness = isOn ? toBrightness(light.attributes.brightness) : null;
		const modes = light.attributes.supported_color_modes;
		return {
			type: "light_bulb",
			id: device.id,
			name: device.name,
			roomId: device.areaId,
			light: {
				entityId: light.entityId,
				isOn,
				brightness,
				color: isOn
					? (toColor(light.attributes.rgb_color) ??
						(brightness === null ? null : DEFAULT_COLOR))
					: null,
				supportsColor: Array.isArray(modes)
					? COLOR_MODES.some((mode) => modes.includes(mode))
					: null,
			},
		};
	},

	journal: ["light"],
});

function toIsOn(value: string | null): boolean | null {
	if (value === "on") return true;
	return value === "off" ? false : null;
}

/** Home Assistant counts from 0 to 255. */
function toBrightness(value: unknown): number | null {
	if (typeof value !== "number" || Number.isNaN(value)) return null;
	return Math.max(0, Math.min(1, value / 255));
}

function toColor(value: unknown): string | null {
	if (!Array.isArray(value) || value.length !== 3) return null;
	const isComponent = (item: unknown) =>
		typeof item === "number" && item >= 0 && item <= 255;
	return value.every(isComponent)
		? `rgb(${value.map(Math.round).join(", ")})`
		: null;
}
