import { defineDevice } from "./define-device.ts";
import { battery, sensor } from "./readers.ts";

export const aqaraClimateSensor = defineDevice({
	matches: ({ manufacturer, model }) =>
		manufacturer === "LUMI" && model === "lumi.sensor_ht.agl02",

	entities: {
		temperature: sensor("temperature"),
		humidity: sensor("humidite"),
		pressure: sensor("pression"),
		battery: battery(),
	},

	project: (device, values) => ({
		type: "climate_sensor",
		id: device.id,
		name: device.name,
		roomId: device.areaId,
		...values,
	}),

	journal: ["temperature", "humidity", "pressure", "battery"],
});
