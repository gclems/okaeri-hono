import { defineDevice } from "./define-device.ts";
import { sensor } from "./readers.ts";

/** Reads the meter of the electricity supplier. */
export const lixeeZlinky = defineDevice({
	matches: ({ manufacturer, model }) =>
		manufacturer === "LiXee" && model === "ZLinky_TIC",

	entities: {
		consumption: sensor("consommation"),
		consumptionTier1: sensor("consommation_tranche_1"),
		consumptionTier2: sensor("consommation_tranche_2"),
		consumptionTier3: sensor("consommation_tranche_3"),
		consumptionTier4: sensor("consommation_tranche_4"),
		consumptionTier5: sensor("consommation_tranche_5"),
		consumptionTier6: sensor("consommation_tranche_6"),
		injectedEnergy: sensor("cumul_recu"),
		activePower: sensor("puissance"),
		activePowerPhaseB: sensor("puissance_phase_b"),
		totalActivePower: sensor("puissance_totale"),
		apparentPower: sensor("puissance_apparente"),
		current: sensor("courant"),
		currentPhaseB: sensor("courant_phase_b"),
		currentPhaseC: sensor("courant_phase_c"),
		voltage: sensor("tension"),
		voltagePhaseB: sensor("tension_phase_b"),
		voltagePhaseC: sensor("tension_phase_c"),
	},

	project: (device, values) => ({
		type: "electricity_meter",
		id: device.id,
		name: device.name,
		roomId: device.areaId,
		...values,
	}),

	// The indexes alone: everything else changes every few seconds.
	journal: [
		"consumption",
		"consumptionTier1",
		"consumptionTier2",
		"consumptionTier3",
		"consumptionTier4",
		"consumptionTier5",
		"consumptionTier6",
		"injectedEnergy",
	],
});
