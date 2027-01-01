import { defineDevice } from "./define-device.ts";
import { battery } from "./readers.ts";

/** The dimmer switch, then the smart button. */
const MODELS = ["RWL022", "ROM001"];

export const hueSwitch = defineDevice({
	matches: ({ manufacturer, model }) =>
		manufacturer === "Signify Netherlands B.V." && MODELS.includes(model ?? ""),

	entities: { battery: battery() },

	project: (device, { battery }) => ({
		type: "switch",
		id: device.id,
		name: device.name,
		roomId: device.areaId,
		battery,
	}),

	journal: ["battery"],
});
