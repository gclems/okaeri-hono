import { expect, it } from "vitest";
import { doorLock } from "#shared/devices.ts";
import { createHomeState } from "../../../../server/home/home-state.ts";
import { entity, hueDevice, stateOf } from "../create-home.ts";

const names = {
	lock: "lock.porte",
	low: "binary_sensor.porte_batterie",
	mode: "select.porte_mode_de_fonctionnement",
	voltage: "sensor.porte_tension_de_batterie",
	battery: "sensor.porte_batterie",
};

type Values = Partial<Record<keyof typeof names, string | null>>;

/** A door lock whose entities all end with `duplicate`. */
function project(
	values: Values = {},
	{ attributes = {}, duplicate = "" } = {},
) {
	const home = createHomeState();
	const ids = Object.entries(names).map(
		([key, name]) =>
			[key as keyof typeof names, `${name}${duplicate}`] as const,
	);
	const all = {
		lock: "unlocked",
		low: "off",
		mode: "normal",
		voltage: "5.9",
		battery: "66",
		...values,
	};
	home.setDevices([
		hueDevice("door", {
			name: "Porte",
			areaId: "entree",
			manufacturer: "Aqara",
			model: "Aqara Smart Lock U200",
		}),
	]);
	home.setEntities(ids.map(([, id]) => entity(id, "door")));
	home.setStates(
		ids.map(([key, id]) =>
			stateOf(id, all[key], key === "lock" ? attributes : {}),
		),
	);
	return doorLock.parse(home.snapshot().devices[0]);
}

it("describes the lock, its battery and its remote control", () => {
	expect(project({}, { attributes: { changed_by: "Keypad" } })).toEqual({
		type: "door_lock",
		id: "door",
		name: "Porte",
		roomId: "entree",
		lock: { entityId: "lock.porte", status: "unlocked", changedBy: "Keypad" },
		isRemotelyControllable: true,
		battery: 66,
	});
});

it("finds entities that Home Assistant had to rename", () => {
	const lock = project(
		{ mode: "no_remote_lock_unlock" },
		{ duplicate: "_2", attributes: { changed_by: null } },
	);
	expect(lock).toMatchObject({
		lock: { entityId: "lock.porte_2", changedBy: null },
		isRemotelyControllable: false,
		battery: 66,
	});
});

it.each([
	["locked", "locked"],
	["locking", "locking"],
	["unlocked", "unlocked"],
	["unlocking", "unlocking"],
	["open", "open"],
	["opening", "opening"],
	["jammed", "jammed"],
	["unknown", "unknown"],
	["unavailable", "unknown"],
	["something new", "unknown"],
	[null, "unknown"],
])("shows the state %s as %s", (value, status) => {
	expect(project({ lock: value }).lock.status).toBe(status);
});

it.each(["unavailable", "unknown", "", " ", "full", "-1", "101", null])(
	"C8: a battery at %j is not known",
	(battery) => {
		expect(project({ battery }).battery).toBeNull();
	},
);

it("C8: an empty battery is at 0", () => {
	expect(project({ battery: "0" }).battery).toBe(0);
});

it("ignores a lock without its main entity", () => {
	const home = createHomeState();
	home.setDevices([
		hueDevice("door", {
			manufacturer: "Aqara",
			model: "Aqara Smart Lock U200",
		}),
	]);
	home.setEntities([entity("sensor.porte_batterie", "door")]);
	expect(home.snapshot().devices).toEqual([]);
});
