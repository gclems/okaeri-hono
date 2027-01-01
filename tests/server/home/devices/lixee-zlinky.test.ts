import { expect, it } from "vitest";
import { electricityMeter } from "#shared/devices.ts";
import { projectSample, projectSilent } from "./project-sample.ts";

const full = {
	type: "electricity_meter",
	id: "meter",
	name: "Compteur",
	roomId: null,
	consumption: { value: 8167.493, unit: "kWh" },
	consumptionTier1: { value: 1, unit: "kWh" },
	consumptionTier2: { value: 2, unit: "kWh" },
	consumptionTier3: { value: 3, unit: "kWh" },
	consumptionTier4: { value: 4, unit: "kWh" },
	consumptionTier5: { value: 5, unit: "kWh" },
	consumptionTier6: { value: 6, unit: "kWh" },
	injectedEnergy: { value: 0, unit: "kWh" },
	activePower: { value: 250, unit: "W" },
	activePowerPhaseB: { value: 0, unit: "W" },
	totalActivePower: { value: 251, unit: "W" },
	apparentPower: { value: 1860, unit: "VA" },
	current: { value: 8, unit: "A" },
	currentPhaseB: { value: 9, unit: "A" },
	currentPhaseC: { value: 10, unit: "A" },
	voltage: { value: 231, unit: "V" },
	voltagePhaseB: { value: 232, unit: "V" },
	voltagePhaseC: { value: 233, unit: "V" },
};

it("describes every measurement of the meter", () => {
	expect(projectSample("electricity_meter")).toEqual(full);
	expect(projectSample("electricity_meter", { duplicate: "_2" })).toEqual(full);
});

it.each([{ manufacturer: "Lixee" }, { model: "ZiPulses" }])(
	"ignores another device: %j",
	(other) => {
		expect(projectSample("electricity_meter", other)).toBeNull();
	},
);

it("C8: a meter that says nothing has no value at all", () => {
	const meter = projectSilent("electricity_meter", "unavailable");
	const { type, id, name, roomId, ...values } = electricityMeter.parse(meter);
	expect([type, id, name, roomId]).toEqual([
		"electricity_meter",
		"meter",
		"Compteur",
		null,
	]);
	expect(new Set(Object.values(values))).toEqual(new Set([null]));
});

it("C8: only what is missing or not known is null", () => {
	expect(
		projectSample("electricity_meter", {
			values: { _tension: ["unavailable", "V"] },
			missing: ["_cumul_recu"],
		}),
	).toEqual({ ...full, voltage: null, injectedEnergy: null });
});
