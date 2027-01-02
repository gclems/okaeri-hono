import { expect, it, vi } from "vitest";
import {
	defineDevice,
	projectDevice,
} from "../../../../server/home/devices/define-device.ts";
import { hueSwitch } from "../../../../server/home/devices/hue-switch.ts";
import { devices } from "../../../../server/home/devices/index.ts";
import { battery } from "../../../../server/home/devices/readers.ts";
import { findEntities } from "../../../../server/home/find-entities.ts";
import {
	createHomeState,
	type EntityState,
	type HomeDevice,
	type HomeOptions,
} from "../../../../server/home/home-state.ts";
import { entity, hueDevice, stateOf } from "../create-home.ts";
import { type Sample, samples, toState } from "../sample-home.ts";

type Described = { device: HomeDevice; states: Record<string, Sample> };

/** What the journal hears of one device, once connected. */
function listen({ device, states }: Described, options?: HomeOptions) {
	const home = createHomeState(options);
	const heard: EntityState[] = [];
	home.subscribeToJournal((journaled) => heard.push(...journaled));
	home.setDevices([device]);
	home.setEntities(Object.keys(states).map((id) => entity(id, device.id)));
	home.setStates(
		Object.entries(states).map(([id, sample]) => toState(id, sample)),
	);
	expect(heard).toEqual([]);
	home.setConnected(true);
	return { home, heard };
}

const unit = ["unit_of_measurement"];

/** C4: for each device, every journaled entity and what is kept beside it. */
const parity: Record<keyof typeof samples, Record<string, string[]>> = {
	light_bulb: { "light.lampadaire": ["brightness", "rgb_color"] },
	dimmer: { "sensor.variateur_batterie": [] },
	button: { "sensor.bouton_batterie": [] },
	climate_sensor: {
		"sensor.climat_salon_temperature": unit,
		"sensor.climat_salon_humidite": unit,
		"sensor.climat_salon_pression": unit,
		"sensor.climat_salon_batterie": [],
	},
	electricity_meter: {
		"sensor.lixee_zlinky_tic_consommation": unit,
		"sensor.lixee_zlinky_tic_consommation_tranche_1": unit,
		"sensor.lixee_zlinky_tic_consommation_tranche_2": unit,
		"sensor.lixee_zlinky_tic_consommation_tranche_3": unit,
		"sensor.lixee_zlinky_tic_consommation_tranche_4": unit,
		"sensor.lixee_zlinky_tic_consommation_tranche_5": unit,
		"sensor.lixee_zlinky_tic_consommation_tranche_6": unit,
		"sensor.lixee_zlinky_tic_cumul_recu": unit,
	},
	car: {
		"sensor.r4_batterie": [],
		"number.r4_niveau_de_charge_cible": [],
		"sensor.r4_autonomie_de_la_batterie": unit,
		"sensor.r4_kilometrage": unit,
		"sensor.r4_etat_du_branchement": [],
		"sensor.r4_etat_de_charge": [],
		"sensor.r4_temps_de_charge_restant": [],
		"device_tracker.r4_localisation": ["latitude", "longitude"],
	},
	weather: {
		"weather.ville_inventee": [],
		"sensor.ville_inventee_temperature": unit,
		"sensor.ville_inventee_humidity": unit,
		"sensor.ville_inventee_pressure": unit,
		"sensor.ville_inventee_wind_speed": unit,
		"sensor.ville_inventee_wind_gust": unit,
		"sensor.ville_inventee_daily_precipitation": unit,
		"sensor.ville_inventee_cloud_cover": [],
		"sensor.ville_inventee_freeze_chance": [],
		"sensor.ville_inventee_rain_chance": [],
		"sensor.ville_inventee_snow_chance": [],
		"sensor.ville_inventee_uv": [],
		"sensor.00_weather_alert": ["Vent violent", "Orages", "Inondation"],
	},
	door_lock: {
		"lock.porte": ["changed_by"],
		"select.porte_mode_de_fonctionnement": [],
		"sensor.porte_batterie": [],
		"binary_sensor.porte_actionneur": [],
		"binary_sensor.porte_batterie": [],
	},
};

const names = Object.keys(parity) as (keyof typeof samples)[];

it.each(names)("C4: keeps the same of %s as Laravel", (name) => {
	const sample: Described = samples[name];
	const states = Object.fromEntries(
		Object.entries(sample.states).map(([id, state]): [string, Sample] => {
			const { value, attributes } = toState(id, state);
			return [id, [value, { ...attributes, friendly_name: id, min: 0 }]];
		}),
	);
	const { heard } = listen({ ...sample, states });
	expect(
		Object.fromEntries(
			heard.map(({ entityId, attributes }) => [
				entityId,
				Object.keys(attributes),
			]),
		),
	).toEqual(parity[name]);
	for (const { entityId, value, attributes } of heard) {
		const given = toState(entityId, states[entityId] ?? null);
		expect(value).toBe(given.value);
		expect(given.attributes).toMatchObject(attributes);
	}
});

it("F5: each journaled name stands for one entity, and only one", () => {
	const all: Described[] = Object.values(samples);
	for (const definition of devices) {
		const recognized = all.flatMap(({ device, states }) => {
			const find = findEntities(
				Object.keys(states).map((id) => ({
					...entity(id, device.id),
					deviceId: device.id,
				})),
				(id) => toState(id, states[id] ?? null),
			);
			return definition.matches(device) &&
				projectDevice(definition, device, find)
				? [{ device, find }]
				: [];
		});
		expect(recognized).not.toEqual([]);
		for (const { device, find } of recognized) {
			const ids = definition.journal.map(
				(name) => definition.entities[name]?.find(find)?.entityId,
			);
			expect(ids).not.toContain(undefined);
			expect(new Set(ids).size, device.model ?? "").toBe(ids.length);
		}
	}
});

it("F5: the types refuse a name that is not read", () => {
	defineDevice({
		...hueSwitch,
		entities: { battery: battery() },
		// @ts-expect-error There is no such name above.
		journal: ["batery"],
	});
});

it.each(["unavailable", "unknown"])(
	"C8: writes %s as a state that is not known",
	(value) => {
		const { heard } = listen({
			device: samples.door_lock.device,
			states: { "lock.porte": value },
		});
		expect(heard).toEqual([stateOf("lock.porte", null)]);
	},
);

it("says nothing of an entity without any state", () => {
	const { home, heard } = listen(samples.door_lock);
	heard.length = 0;
	home.removeState("lock.porte");
	expect(heard.map(({ entityId }) => entityId)).not.toContain("lock.porte");
	expect(heard).not.toEqual([]);
});

it("T2: ignores a device that Okaeri does not recognize, and T3 the helpers", () => {
	const states = {
		"lock.porte": "locked",
		"sensor.porte_batterie": "12",
		"input_boolean.porte_vacances": "on",
	};
	const { device } = samples.door_lock;
	const other = { ...device, model: "Aqara Smart Lock U300" };
	expect(listen({ device: other, states }).heard).toEqual([]);
	// A room that Hue presents as a light.
	const room = hueDevice("room", { model: "Room" });
	expect(listen({ device: room, states: { "light.r": "on" } }).heard).toEqual(
		[],
	);
	const { heard } = listen({ device, states });
	expect(heard.map(({ entityId }) => entityId)).toEqual([
		"lock.porte",
		"sensor.porte_batterie",
	]);
});

it("C6: what fails for the journal is said once, and stays on screen", () => {
	const onJournalError = vi.fn();
	const onDeviceError = vi.fn();
	const fragile = defineDevice({
		...hueSwitch,
		entities: {
			battery: {
				...battery(),
				keep: () => {
					throw new Error("broken");
				},
			},
		},
	});
	const { home, heard } = listen(samples.dimmer, {
		definitions: [fragile],
		onDeviceError,
		onJournalError,
	});
	home.setState(stateOf("sensor.variateur_batterie", "17"));
	expect(heard).toEqual([]);
	expect(onJournalError).toHaveBeenCalledOnce();
	expect(onDeviceError).not.toHaveBeenCalled();
	expect(home.snapshot().devices).toMatchObject([{ battery: 17 }]);
});
