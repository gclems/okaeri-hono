import type { Car } from "#shared/devices.ts";
import { defineDevice, type FoundEntity } from "./define-device.ts";
import {
	battery,
	byDomainAndSuffix,
	durationInMinutes,
	only,
	percentage,
	sensor,
	sensorState,
} from "./readers.ts";

/** "plug_error" and "plug_unknown" do not tell whether the car is plugged. */
const PLUGGED: Record<string, boolean> = {
	plugged: true,
	plugged_waiting_for_charge: true,
	unplugged: false,
};

export const renault4 = defineDevice({
	matches: ({ manufacturer, model }) =>
		manufacturer === "Renault" && model === "R4 e-tech",

	entities: {
		battery: battery(),
		targetCharge: percentage("number", "niveau_de_charge_cible"),
		range: sensor("autonomie_de_la_batterie"),
		mileage: sensor("kilometrage"),
		plug: sensorState("etat_du_branchement"),
		/** Also tells about the flap. */
		charge: sensorState("etat_de_charge"),
		remainingChargingMinutes: durationInMinutes("temps_de_charge_restant"),
		location: byDomainAndSuffix(
			"device_tracker",
			"localisation",
			only("latitude", "longitude"),
		),
	},

	project: (device, { plug, charge, location, ...values }) => ({
		type: "car",
		id: device.id,
		name: device.name,
		roomId: device.areaId,
		...values,
		isPlugged: plug === null ? null : (PLUGGED[plug] ?? null),
		isCharging: charge === null ? null : charge === "charge_in_progress",
		isFlapOpen: charge === null ? null : charge === "energy_flap_opened",
		coordinates: toCoordinates(location),
	}),

	journal: [
		"battery",
		"targetCharge",
		"range",
		"mileage",
		"plug",
		"charge",
		"remainingChargingMinutes",
		"location",
	],
});

/** Null unless both are known: 0 would be a place at sea. */
function toCoordinates(location: FoundEntity | null): Car["coordinates"] {
	if (!location || location.value === null) return null;
	const { latitude, longitude } = location.attributes;
	return isWithin(latitude, 90) && isWithin(longitude, 180)
		? { latitude, longitude }
		: null;
}

const isWithin = (value: unknown, limit: number): value is number =>
	typeof value === "number" && Math.abs(value) <= limit;
