import { expect, it } from "vitest";
import { projectSample, projectSilent } from "./project-sample.ts";

const full = {
	type: "climate_sensor",
	id: "climate",
	name: "Climat du salon",
	roomId: "salon",
	temperature: { value: 21.37, unit: "°C" },
	humidity: { value: 48.2, unit: "%" },
	pressure: { value: 1013.4, unit: "hPa" },
	battery: 87,
};
const unknown = {
	temperature: null,
	humidity: null,
	pressure: null,
	battery: null,
};

it("describes the climate of a room", () => {
	expect(projectSample("climate_sensor")).toEqual(full);
});

it("finds entities that Home Assistant had to rename", () => {
	expect(projectSample("climate_sensor", { duplicate: "_2" })).toEqual(full);
});

it.each([{ manufacturer: "Aqara" }, { model: "lumi.weather" }])(
	"ignores another device: %j",
	(other) => {
		expect(projectSample("climate_sensor", other)).toBeNull();
	},
);

it.each(["unavailable", "unknown", "", "warm"])(
	"C8: a value at %j is not known",
	(value) => {
		expect(projectSilent("climate_sensor", value)).toEqual({
			...full,
			...unknown,
		});
	},
);

it("C8: zero is a value", () => {
	expect(
		projectSample("climate_sensor", { values: { _temperature: ["0", "°C"] } }),
	).toMatchObject({ temperature: { value: 0, unit: "°C" } });
});

// In Laravel, a sensor without pressure lost its other values as well.
it("keeps the other values when an entity is missing", () => {
	expect(projectSample("climate_sensor", { missing: ["_pression"] })).toEqual({
		...full,
		pressure: null,
	});
});
