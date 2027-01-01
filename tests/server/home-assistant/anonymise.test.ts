import { describe, expect, it } from "vitest";
import type {
	HomeDevice,
	RegisteredEntity,
} from "../../../server/home/home-state.ts";
import {
	anonymise,
	type RawHome,
} from "../../../server/home-assistant/anonymise.ts";

const device = (
	id: string,
	manufacturer: string | null,
	model: string | null,
	overrides: Partial<HomeDevice> = {},
): HomeDevice => ({
	id,
	name: id,
	areaId: null,
	manufacturer,
	model,
	isDisabled: false,
	isVirtual: false,
	...overrides,
});

const entity = (
	id: string,
	deviceId: string | null,
	overrides: Partial<RegisteredEntity> = {},
): RegisteredEntity => ({
	id,
	name: id,
	deviceId,
	platform: "zha",
	isDisabled: false,
	...overrides,
});

const state = (
	entityId: string,
	value: string | null,
	attributes: Record<string, unknown> = {},
) => ({ entityId, value, attributes });

const empty: RawHome = { rooms: [], devices: [], entities: [], states: [] };

describe("what recognition and display need", () => {
	const capture = anonymise({
		rooms: [
			{
				id: "chambre_de_zoe",
				name: "Chambre de Zoé",
				temperatureEntityId: "sensor.zoe_temperature_2",
				humidityEntityId: "sensor.unrelated",
			},
		],
		devices: [
			device("a", "LUMI", "lumi.sensor_ht.agl02", { areaId: "chambre_de_zoe" }),
			device("b", "Renault", "R4 e-tech", { isDisabled: true }),
			device("c", "Météo-France", "Météo-France mobile API", {
				isVirtual: true,
			}),
			device("d", "Aqara", "Aqara Smart Lock U200"),
			device("e", "Signify Netherlands B.V.", "Zone"),
			device("f", "Someone", "Something"),
			device("g", "Signify Netherlands B.V.", "Bridge"),
		],
		entities: [
			entity("sensor.zoe_temperature_2", "a"),
			entity("sensor.zoe_batterie_2", "a"),
			entity("sensor.renault_kilometrage", "b"),
			entity("sensor.renault_autonomie_de_la_batterie", "b"),
			entity("sensor.renault_etat_de_charge", "b"),
			entity("device_tracker.renault_localisation", "b"),
			entity("sensor.nantes_temperature", "c"),
			entity("sensor.44_weather_alert", "c"),
			entity("weather.nantes", "c"),
			entity("lock.porte_dupont", "d"),
			entity("select.porte_dupont_mode_de_fonctionnement", "d"),
			entity("light.etage", "e"),
			entity("sensor.f_temperature", "f"),
			entity("sensor.disabled_batterie", "a", { isDisabled: true }),
		],
		states: [
			state("sensor.zoe_temperature_2", "19.53", {
				unit_of_measurement: "°C",
				device_class: "temperature",
				friendly_name: "Température de Zoé",
			}),
			state("sensor.zoe_batterie_2", "unavailable"),
			state("sensor.renault_kilometrage", "12345"),
			state("sensor.renault_etat_de_charge", "charge_in_progress", {
				options: ["charge_in_progress", "Dupont"],
			}),
			state("device_tracker.renault_localisation", "Maison des Dupont", {
				latitude: 47.2184,
				longitude: -1.5536,
				source_type: "gps",
			}),
			state("sensor.44_weather_alert", "Jaune", { Orages: "Jaune" }),
			state("weather.nantes", "partlycloudy", { temperature: 12 }),
			state("lock.porte_dupont", "unlocked", { changed_by: "Zoé" }),
			state("light.etage", "on", {
				brightness: 128,
				rgb_color: [255, 200, 100],
				supported_color_modes: ["color_temp", "xy"],
			}),
			state("sensor.f_temperature", "20"),
			state("input_boolean.zoe_absente", "on", { editable: true }),
			state("input_number.code", "4321"),
		],
	});

	it("counts the whole home, but describes known devices only", () => {
		expect(capture.counts).toEqual({
			rooms: 1,
			devices: 7,
			entities: 13,
			states: 12,
			inputs: 2,
		});
		expect(capture.devices).toHaveLength(5);
		expect(capture.entities).toHaveLength(12);
	});

	it("keeps models, links between items and useful endings", () => {
		expect(capture.rooms).toEqual([
			{
				area_id: "area_1",
				name: "Area 1",
				temperature_entity_id: "sensor.device_1_temperature_2",
				humidity_entity_id: null,
			},
		]);
		expect(capture.devices[0]).toEqual({
			id: "device_1",
			area_id: "area_1",
			name: "Device 1",
			name_by_user: null,
			manufacturer: "LUMI",
			model: "lumi.sensor_ht.agl02",
			disabled_by: null,
			entry_type: null,
		});
		expect(capture.devices[1]).toMatchObject({ disabled_by: "user" });
		expect(capture.devices[2]).toMatchObject({ entry_type: "service" });
		expect(capture.devices[4]).toMatchObject({ model: "Zone" });
		expect(
			capture.entities.map((item) => (item as { entity_id: string }).entity_id),
		).toEqual([
			"sensor.device_1_temperature_2",
			"sensor.device_1_batterie_2",
			"sensor.device_2_kilometrage",
			"sensor.device_2_autonomie_de_la_batterie",
			"sensor.device_2_etat_de_charge",
			"device_tracker.device_2_localisation",
			"sensor.extra7_temperature",
			"sensor.extra8_weather_alert",
			"weather.extra9",
			"lock.device_4",
			"select.device_4_mode_de_fonctionnement",
			"light.extra12",
		]);
	});

	it("keeps safe values, and replaces the others", () => {
		const fixed = {
			last_changed: "2027-01-01T00:00:00+00:00",
			last_updated: "2027-01-01T00:00:00+00:00",
		};
		expect(capture.states).toEqual(
			[
				state("sensor.device_1_temperature_2", "19.53", {
					unit_of_measurement: "°C",
					device_class: "temperature",
					friendly_name: "Entity 1",
				}),
				state("sensor.device_1_batterie_2", "unavailable"),
				state("sensor.device_2_kilometrage", "12345"),
				state("sensor.device_2_etat_de_charge", "charge_in_progress", {
					options: ["charge_in_progress"],
				}),
				state("device_tracker.device_2_localisation", "redacted", {
					latitude: 45,
					longitude: 3,
					source_type: "gps",
				}),
				state("sensor.extra8_weather_alert", "Jaune", { Orages: "Jaune" }),
				state("weather.extra9", "partlycloudy", { temperature: 12 }),
				state("lock.device_4", "unlocked", { changed_by: "redacted" }),
				state("light.extra12", "on", {
					brightness: 128,
					rgb_color: [255, 200, 100],
					supported_color_modes: ["color_temp", "xy"],
				}),
				state("input_boolean.input_1", "on", { editable: true }),
				state("input_number.input_2", "redacted"),
			].map(({ entityId, value, attributes }) => ({
				entity_id: entityId,
				state: value,
				attributes,
				...fixed,
			})),
		);
	});
});

describe("personal data", () => {
	const text = "Dupont";
	const number = 987_654_321;
	const secrets = /dupont|9876|54321/i;

	/** A secret of every type, under every key given. */
	const attributes = (keys: string[]) =>
		keys.flatMap((key) =>
			[
				text,
				number,
				[text, number],
				[number, number],
				[number, number, number],
				{ [text]: number, nested: [text] },
			].map((value) => ({ [key]: value })),
		);

	const keys = (
		"unit_of_measurement temperature_unit pressure_unit wind_speed_unit " +
		"visibility_unit precipitation_unit device_class state_class source_type " +
		"latitude longitude gps_accuracy brightness color_mode " +
		"supported_color_modes rgb_color hs_color xy_color color_temp min_mireds " +
		"max_mireds color_temp_kelvin min_color_temp_kelvin max_color_temp_kelvin " +
		"supported_features is_hue_group assumed_state editable options " +
		"temperature dew_point humidity pressure wind_speed wind_gust_speed " +
		"wind_bearing cloud_coverage uv_index visibility friendly_name attribution " +
		"changed_by code_format effect effect_list entity_picture icon max min " +
		"mode step Orages access_token ssid vin serial mac ip user_id " +
		"constructor __proto__ Dupont dupont_987654321"
	).split(" ");

	const models: [string, string][] = [
		["LUMI", "lumi.sensor_ht.agl02"],
		["Signify Netherlands B.V.", "RWL022"],
		["Signify Netherlands B.V.", "ROM001"],
		["Renault", "R4 e-tech"],
		["Météo-France", "Météo-France mobile API"],
		["LiXee", "ZLinky_TIC"],
		["Aqara", "Aqara Smart Lock U200"],
		[`Philips ${text}`, `${text} ${number}`],
		[text, text],
	];
	const endings = [
		...["", "_batterie", "_etat_de_charge", "_kilometrage", "_weather_alert"],
		...["_localisation", "_mode_de_fonctionnement", `_${text}`, `_${number}`],
		...[`_batterie_${number}`, `_uv_${text}`],
	];
	const domains = [
		...["sensor", "light", "lock", "weather", "select", "device_tracker"],
		...["binary_sensor", "number", "update", text, "constructor"],
	];

	it.each(models)("removes all of it from %s %s", (manufacturer, model) => {
		const id = `${text}-${number}`;
		const entities = domains.flatMap((domain) =>
			endings.map((ending) =>
				entity(`${domain}.${text}_maison${ending}`, id, {
					name: text,
					platform: text,
				}),
			),
		);
		const inputs = [
			"input_text",
			"input_number",
			"input_boolean",
			"input_dupont",
		].map((domain) => `${domain}.${text}`);
		const variants = attributes(keys);
		const ids = [...entities.map((item) => item.id), ...inputs];
		const capture = anonymise({
			rooms: [
				{
					id,
					name: text,
					temperatureEntityId: `sensor.${text}_maison_batterie`,
					humidityEntityId: `sensor.${text}`,
				},
			],
			devices: [
				device(id, manufacturer, model, { name: text, areaId: id }),
				device(text, manufacturer, model, { areaId: text }),
			],
			entities,
			states: [
				...ids.map((entityId) => state(entityId, text)),
				...ids.map((entityId) => state(entityId, String(number * 1_000))),
				...variants.map((item, index) =>
					state(ids[index % ids.length] ?? "", "on", item),
				),
				...variants.map((item) =>
					state(`sensor.${text}_maison_weather_alert`, "Vert", item),
				),
			],
		});
		expect(JSON.stringify(capture)).not.toMatch(secrets);
		const isKnown = manufacturer !== text;
		expect(capture.devices.length > 0).toBe(isKnown);
		expect(capture.states.length).toBeGreaterThan(0);
	});

	it("never keeps the number at the end of an id", () => {
		const capture = anonymise({
			...empty,
			devices: [
				device("a", "Signify Netherlands B.V.", "Room"),
				device("b", "LUMI", "lumi.sensor_ht.agl02"),
			],
			entities: [
				entity("light.rue_du_bac_12", "a"),
				entity("sensor.bac_7_temperature_7", "b"),
				entity("sensor.bac_7_batterie_7", "b"),
			],
			states: [state("light.rue_du_bac_12", "on")],
		});
		expect(JSON.stringify(capture)).not.toMatch(/bac|12|7_|_7/);
		expect(capture.entities).toMatchObject([
			{ entity_id: "light.extra1_2" },
			{ entity_id: "sensor.device_2_temperature_2" },
			{ entity_id: "sensor.device_2_batterie_2" },
		]);
	});

	it("leaves nothing of a home without known devices but counts", () => {
		const capture = anonymise({
			...empty,
			devices: [device(text, text, text)],
			entities: [entity(`sensor.${text}`, text)],
			states: [state(`person.${text}`, text)],
		});
		expect(capture).toEqual({
			counts: { rooms: 0, devices: 1, entities: 1, states: 1, inputs: 0 },
			rooms: [],
			devices: [],
			entities: [],
			states: [],
		});
	});
});
