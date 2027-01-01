import { expect, it } from "vitest";
import { projectSample, projectSilent } from "./project-sample.ts";

const full = {
	type: "car",
	id: "car",
	name: "renault 4",
	roomId: null,
	battery: 64,
	targetCharge: 80,
	range: { value: 243, unit: "km" },
	mileage: { value: 12345, unit: "km" },
	isPlugged: true,
	isCharging: true,
	isFlapOpen: false,
	remainingChargingMinutes: 125,
	coordinates: { latitude: 45, longitude: 3 },
};
const unknown = {
	battery: null,
	targetCharge: null,
	range: null,
	mileage: null,
	isPlugged: null,
	isCharging: null,
	isFlapOpen: null,
	remainingChargingMinutes: null,
	coordinates: null,
};

it("describes the car", () => {
	expect(projectSample("car")).toEqual(full);
	expect(projectSample("car", { duplicate: "_2" })).toEqual(full);
});

it.each([{ manufacturer: "RENAULT" }, { model: "R5 e-tech" }])(
	"ignores another device: %j",
	(other) => {
		expect(projectSample("car", other)).toBeNull();
	},
);

it.each(["unavailable", "unknown"])(
	"C8: nothing is known of a car that is %s",
	(value) => {
		expect(projectSilent("car", value)).toEqual({ ...full, ...unknown });
	},
);

// Laravel gave up on the whole car.
it("C8: keeps a car without most of its entities", () => {
	const missing = [
		...["cible", "_la_batterie", "_kilometrage", "_branchement", "_charge"],
		...["_restant", "_localisation"],
	];
	expect(projectSample("car", { missing })).toEqual({
		...full,
		...unknown,
		battery: 64,
	});
});

it.each([
	["plugged", true],
	["plugged_waiting_for_charge", true],
	["unplugged", false],
	["plug_error", null],
	["plug_unknown", null],
])("reads the plug state %s as %s", (state, isPlugged) => {
	expect(
		projectSample("car", { values: { _etat_du_branchement: state } }),
	).toEqual({ ...full, isPlugged });
});

it.each([
	["charge_in_progress", true, false],
	["energy_flap_opened", false, true],
	["not_in_charge", false, false],
	["charge_ended", false, false],
	["charge_error", false, false],
])("reads the charge state %s", (state, isCharging, isFlapOpen) => {
	expect(projectSample("car", { values: { _etat_de_charge: state } })).toEqual({
		...full,
		isCharging,
		isFlapOpen,
	});
});

it.each([
	["125", "min", 125],
	["2.5", "h", 150],
	["5400", "s", 90],
	["0", "h", 0],
	["125", "parsec", 125],
	["125", {}, 125],
	["unavailable", "h", null],
])("reads a remaining time of %s %j as %s minutes", (value, unit, minutes) => {
	expect(projectSample("car", { values: { _restant: [value, unit] } })).toEqual(
		{ ...full, remainingChargingMinutes: minutes },
	);
});

it.each([
	{},
	{ latitude: 45 },
	{ latitude: null, longitude: null },
	{ latitude: "45", longitude: "3" },
	{ latitude: 91, longitude: 3 },
])("C8: %j is not a place", (attributes) => {
	expect(
		projectSample("car", {
			values: { _localisation: ["not_home", attributes] },
		}),
	).toEqual({ ...full, coordinates: null });
});
