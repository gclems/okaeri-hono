import {
	type EntityState,
	type HomeDevice,
	isKeptEntity,
	type RegisteredEntity,
	type Room,
} from "../home/home-state.ts";

export type RawHome = {
	rooms: Room[];
	devices: HomeDevice[];
	entities: RegisteredEntity[];
	states: EntityState[];
};

/** Lists have the shape Home Assistant gives them, so that tests can replay them. */
export type Capture = {
	/** Of the whole home, including what is left out below. */
	counts: {
		rooms: number;
		devices: number;
		entities: number;
		states: number;
		inputs: number;
	};
	rooms: object[];
	devices: object[];
	entities: object[];
	states: object[];
};

const REDACTED = "redacted";
const FIXED_DATE = "2027-01-01T00:00:00+00:00";

/** Returns the value when it is proven safe, otherwise undefined. */
type Check = (value: unknown) => unknown;

const oneOf =
	(...allowed: string[]): Check =>
	(value) =>
		allowed.find((item) => item === value);

const between =
	(min: number, max: number): Check =>
	(value) =>
		typeof value === "number" && value >= min && value <= max
			? value
			: undefined;

/** States are texts, numbers included. */
const numericText = (min: number, max: number): Check => {
	const check = between(min, max);
	return (value) =>
		typeof value === "string" &&
		/^-?\d{1,9}(\.\d{1,15})?$/.test(value) &&
		check(Number(value)) !== undefined
			? value
			: undefined;
};

const numbers =
	(length: number, min: number, max: number): Check =>
	(value) =>
		Array.isArray(value) &&
		value.length === length &&
		value.every((item) => between(min, max)(item) !== undefined)
			? value
			: undefined;

/** Keeps the known items of a list, and drops the others. */
const someOf =
	(...allowed: string[]): Check =>
	(value) =>
		Array.isArray(value)
			? allowed.filter((item) => value.includes(item))
			: undefined;

const boolean: Check = (value) =>
	typeof value === "boolean" ? value : undefined;

const fixed =
	(replacement: unknown): Check =>
	() =>
		replacement;

const percentage = numericText(0, 100);
const energy = numericText(0, 999_999_999);
const power = numericText(-100_000, 100_000);
const current = numericText(-1_000, 1_000);
const voltage = numericText(0, 1_000);
const wind = numericText(0, 500);
const pressure = numericText(0, 2_000);
const temperature = numericText(-100, 100);
const onOff = oneOf("on", "off");

const chargeStates = [
	"not_in_charge",
	"waiting_for_a_planned_charge",
	"charge_ended",
	"waiting_for_current_charge",
	"energy_flap_opened",
	"charge_in_progress",
	"charge_error",
];
const plugStates = [
	"unplugged",
	"plugged",
	"plugged_waiting_for_charge",
	"plug_error",
	"plug_unknown",
];
const lockModes = [
	"normal",
	"vacation",
	"privacy",
	"no_remote_lock_unlock",
	"passage",
];
const alertLevels = ["Vert", "Jaune", "Orange", "Rouge"];

/** Endings of entity ids that Okaeri recognizes, and the states they can have. */
const suffixes: Record<string, Record<string, Check>> = {
	sensor: {
		batterie: percentage,
		pression: pressure,
		humidite: percentage,
		temperature,
		// Renault
		autonomie_de_la_batterie: numericText(0, 2_000),
		kilometrage: numericText(0, 2_000_000),
		etat_de_charge: oneOf(...chargeStates),
		etat_du_branchement: oneOf(...plugStates),
		temps_de_charge_restant: numericText(0, 10_000),
		// ZLinky
		consommation: energy,
		consommation_tranche_1: energy,
		consommation_tranche_2: energy,
		consommation_tranche_3: energy,
		consommation_tranche_4: energy,
		consommation_tranche_5: energy,
		consommation_tranche_6: energy,
		cumul_recu: energy,
		puissance: power,
		puissance_phase_b: power,
		puissance_totale: power,
		puissance_apparente: power,
		courant: current,
		courant_phase_b: current,
		courant_phase_c: current,
		tension: voltage,
		tension_phase_b: voltage,
		tension_phase_c: voltage,
		// Météo-France
		cloud_cover: percentage,
		freeze_chance: percentage,
		humidity: percentage,
		daily_precipitation: numericText(0, 2_000),
		pressure,
		rain_chance: percentage,
		snow_chance: percentage,
		uv: numericText(0, 20),
		weather_alert: oneOf(...alertLevels, "green", "yellow", "orange", "red"),
		wind_gust: wind,
		wind_speed: wind,
	},
	number: { niveau_de_charge_cible: percentage },
	select: { mode_de_fonctionnement: oneOf(...lockModes) },
	device_tracker: { localisation: oneOf("home", "not_home") },
	binary_sensor: { actionneur: onOff, batterie: onOff },
};

/** States of the entities recognized by their domain alone. */
const domainStates: Record<string, Check> = {
	light: onOff,
	lock: oneOf(
		"locked",
		"locking",
		"unlocked",
		"unlocking",
		"open",
		"opening",
		"jammed",
	),
	weather: oneOf(
		"sunny",
		"clear-night",
		"partlycloudy",
		"cloudy",
		"fog",
		"windy",
		"windy-variant",
		"rainy",
		"pouring",
		"lightning",
		"lightning-rainy",
		"hail",
		"snowy",
		"snowy-rainy",
		"exceptional",
	),
};

const otherDomains = [
	"button",
	"event",
	"switch",
	"update",
	"scene",
	"input_boolean",
	"input_button",
	"input_datetime",
	"input_number",
	"input_select",
	"input_text",
];

const platforms = oneOf(
	"hue",
	"matter",
	"meteo_france",
	"mqtt",
	"renault",
	"zha",
);

const unit = oneOf(
	..."% °C °F K hPa mbar Pa bar km m mi km/h m/s mph mm mm/h in".split(" "),
	..."W kW VA kVA Wh kWh MWh A mA V mV min s h d lx UV UV index".split(" "),
	"UV index",
);
const colorModes = [
	..."onoff brightness color_temp hs xy rgb rgbw rgbww white unknown".split(
		" ",
	),
];

/** Attributes whose name says nothing about the home, and their safe values. */
const attributeChecks: Record<string, Check> = {
	unit_of_measurement: unit,
	temperature_unit: unit,
	pressure_unit: unit,
	wind_speed_unit: unit,
	visibility_unit: unit,
	precipitation_unit: unit,
	device_class: oneOf(
		..."battery temperature humidity pressure atmospheric_pressure".split(" "),
		..."distance duration enum energy power apparent_power current".split(" "),
		..."voltage precipitation wind_speed plug lock".split(" "),
	),
	state_class: oneOf("measurement", "total", "total_increasing"),
	source_type: oneOf("gps", "router", "bluetooth", "bluetooth_le"),
	// A recognizable place is worse than an obviously false one.
	latitude: fixed(45),
	longitude: fixed(3),
	gps_accuracy: fixed(10),
	brightness: between(0, 255),
	color_mode: oneOf(...colorModes),
	supported_color_modes: someOf(...colorModes),
	rgb_color: numbers(3, 0, 255),
	hs_color: numbers(2, 0, 360),
	xy_color: numbers(2, 0, 1),
	color_temp: between(0, 1_000),
	min_mireds: between(0, 1_000),
	max_mireds: between(0, 1_000),
	color_temp_kelvin: between(0, 20_000),
	min_color_temp_kelvin: between(0, 20_000),
	max_color_temp_kelvin: between(0, 20_000),
	supported_features: between(0, 65_535),
	is_hue_group: boolean,
	assumed_state: boolean,
	editable: boolean,
	options: someOf(...chargeStates, ...plugStates, ...lockModes),
	temperature: between(-100, 100),
	dew_point: between(-100, 100),
	humidity: between(0, 100),
	pressure: between(0, 2_000),
	wind_speed: between(0, 500),
	wind_gust_speed: between(0, 500),
	wind_bearing: between(0, 360),
	cloud_coverage: between(0, 100),
	uv_index: between(0, 20),
	visibility: between(0, 1_000),
};

/** Keys kept to show that the attribute exists. Values never are. */
const redactedAttributes = new Set([
	"attribution",
	"changed_by",
	"code_format",
	"effect",
	"effect_list",
	"entity_picture",
	"icon",
	"max",
	"min",
	"mode",
	"step",
]);

const alertRisks = new Set([
	"Vent violent",
	"Pluie-inondation",
	"Orages",
	"Inondation",
	"Neige-verglas",
	"Canicule",
	"Grand-froid",
	"Avalanches",
	"Vagues-submersion",
]);

const exactModels: [manufacturer: string, model: string][] = [
	["LUMI", "lumi.sensor_ht.agl02"],
	["Signify Netherlands B.V.", "RWL022"],
	["Signify Netherlands B.V.", "ROM001"],
	["Renault", "R4 e-tech"],
	["Météo-France", "Météo-France mobile API"],
	["LiXee", "ZLinky_TIC"],
	["Aqara", "Aqara Smart Lock U200"],
];

/** Hue presents a whole room or zone as one more light. */
const hueGroups = oneOf("Room", "Zone");

/** Manufacturer and model of a device Okaeri recognizes, otherwise null. */
function recognize(
	device: HomeDevice,
	entities: RegisteredEntity[],
): { manufacturer: string; model: unknown } | null {
	const exact = exactModels.find(
		([manufacturer, model]) =>
			manufacturer === device.manufacturer && model === device.model,
	);
	if (exact) return { manufacturer: exact[0], model: exact[1] };

	const brand = ["signify", "philips"].find((name) =>
		device.manufacturer?.toLowerCase().includes(name),
	);
	if (!brand || !entities.some(({ id }) => domainOf(id) === "light")) {
		return null;
	}
	return {
		manufacturer: brand === "signify" ? "Signify Netherlands B.V." : "Philips",
		model: device.model && (hueGroups(device.model) ?? REDACTED),
	};
}

const domainOf = (entityId: string) => entityId.split(".", 1)[0] ?? "";
const localIdOf = (entityId: string) =>
	entityId.slice(entityId.indexOf(".") + 1);

/** What all entity ids of a device start and end with, as Laravel finds it. */
function commonParts(localIds: string[]): { prefix: string; ending: string } {
	const [first = "", ...others] = localIds.map((localId) => `${localId}_`);
	let length = others.length === 0 ? 0 : first.length;
	for (const other of others) {
		while (!other.startsWith(first.slice(0, length))) length -= 1;
	}
	const ending = localIds[0]?.match(/_\d+$/)?.[0] ?? "";
	return {
		prefix: first.slice(0, first.lastIndexOf("_", length - 1) + 1),
		ending: localIds.every((localId) => localId.endsWith(ending)) ? ending : "",
	};
}

type Pseudonym = { entityId: string; name: string; checkState: Check };

/**
 * Hides who lives in a home: what is not proven safe is replaced or left out.
 * Only devices Okaeri recognizes and `input_*` helpers are described, the rest
 * is counted. Presence and measurements remain: the result must stay private.
 */
export function anonymise(home: RawHome): Capture {
	const kept = home.entities.filter(isKeptEntity);
	const inputs = home.states.filter(({ entityId }) =>
		entityId.startsWith("input_"),
	);
	const roomIds = new Map(
		home.rooms.map((room, index) => [room.id, `area_${index + 1}`]),
	);
	const pseudonyms = new Map<string, Pseudonym>();
	const devices: object[] = [];
	const entities: object[] = [];

	for (const device of home.devices) {
		const own = kept.filter(({ deviceId }) => deviceId === device.id);
		const family = recognize(device, own);
		if (!family) continue;
		const deviceId = `device_${devices.length + 1}`;
		devices.push({
			id: deviceId,
			area_id: roomIds.get(device.areaId ?? "") ?? null,
			name: `Device ${devices.length + 1}`,
			name_by_user: null,
			...family,
			disabled_by: device.isDisabled ? "user" : null,
			entry_type: device.isVirtual ? "service" : null,
		});
		const parts = commonParts(own.map(({ id }) => localIdOf(id)));
		for (const entity of own) {
			const number = entities.length + 1;
			const pseudonym = {
				...renameEntity(entity.id, deviceId, number, parts),
				name: `Entity ${number}`,
			};
			pseudonyms.set(entity.id, pseudonym);
			entities.push({
				entity_id: pseudonym.entityId,
				device_id: deviceId,
				name: null,
				original_name: pseudonym.name,
				platform: entity.platform && (platforms(entity.platform) ?? REDACTED),
				disabled_by: null,
			});
		}
	}

	for (const [index, { entityId }] of inputs.entries()) {
		const domain = knownDomain(entityId);
		pseudonyms.set(entityId, {
			entityId: `${domain}.input_${index + 1}`,
			name: `Input ${index + 1}`,
			// Anything else could be a code, a name or a habit.
			checkState: domain === "input_boolean" ? onOff : () => undefined,
		});
	}

	const pseudonymOf = (entityId: string | null) =>
		pseudonyms.get(entityId ?? "")?.entityId ?? null;

	return {
		counts: {
			rooms: home.rooms.length,
			devices: home.devices.length,
			entities: kept.length,
			states: home.states.length,
			inputs: inputs.length,
		},
		rooms: home.rooms.map((room, index) => ({
			area_id: roomIds.get(room.id),
			name: `Area ${index + 1}`,
			temperature_entity_id: pseudonymOf(room.temperatureEntityId),
			humidity_entity_id: pseudonymOf(room.humidityEntityId),
		})),
		devices,
		entities,
		states: home.states.flatMap((state) => {
			const pseudonym = pseudonyms.get(state.entityId);
			return pseudonym ? [anonymiseState(state, pseudonym)] : [];
		}),
	};
}

function knownDomain(entityId: string): string {
	const domain = domainOf(entityId);
	return Object.hasOwn(suffixes, domain) ||
		Object.hasOwn(domainStates, domain) ||
		otherDomains.includes(domain)
		? domain
		: "other";
}

/** Replaces the device part of an entity id, and keeps a recognized ending. */
function renameEntity(
	entityId: string,
	deviceId: string,
	number: number,
	{ prefix, ending }: { prefix: string; ending: string },
): Omit<Pseudonym, "name"> {
	const domain = knownDomain(entityId);
	const localId = localIdOf(entityId);
	const body = localId.slice(0, localId.length - ending.length);
	const known = suffixes[domain] ?? {};
	// The real number could be one of a street, or a year.
	const safeEnding = ending && "_2";
	const rename = (name: string, checkState: Check | undefined) => ({
		entityId: `${domain}.${name}${safeEnding}`,
		checkState: domainStates[domain] ?? checkState ?? (() => undefined),
	});

	if (prefix && `${body}_` === prefix) return rename(deviceId, undefined);
	const rest = body.slice(prefix.length);
	if (prefix && Object.hasOwn(known, rest)) {
		return rename(`${deviceId}_${rest}`, known[rest]);
	}
	// The longest ending wins: "autonomie_de_la_batterie" over "batterie".
	const suffix = Object.keys(known)
		.filter((name) => rest.endsWith(`_${name}`))
		.sort((a, b) => b.length - a.length)[0];
	const name = prefix ? `${deviceId}_extra${number}` : `extra${number}`;
	return suffix
		? rename(`${name}_${suffix}`, known[suffix])
		: rename(name, undefined);
}

function anonymiseState(
	{ value, attributes }: EntityState,
	{ entityId, name, checkState }: Pseudonym,
): object {
	const unavailable = oneOf("unavailable", "unknown")(value);
	return {
		entity_id: entityId,
		state:
			value === null ? null : (unavailable ?? checkState(value) ?? REDACTED),
		attributes: anonymiseAttributes(attributes, entityId, name),
		last_changed: FIXED_DATE,
		last_updated: FIXED_DATE,
	};
}

function anonymiseAttributes(
	attributes: Record<string, unknown>,
	entityId: string,
	name: string,
): Record<string, unknown> {
	const isAlert = entityId.endsWith("_weather_alert");
	const result: Record<string, unknown> = {};
	let unknownKeys = 0;
	for (const [key, value] of Object.entries(attributes)) {
		const placeholder = placeholderFor(value);
		if (key === "friendly_name") {
			result[key] = name;
		} else if (Object.hasOwn(attributeChecks, key)) {
			result[key] =
				value === null ? null : (attributeChecks[key]?.(value) ?? placeholder);
		} else if (isAlert && alertRisks.has(key)) {
			result[key] = oneOf(...alertLevels)(value) ?? placeholder;
		} else if (redactedAttributes.has(key)) {
			result[key] = placeholder;
		} else {
			// Even the name of an attribute can be personal.
			unknownKeys += 1;
			result[`unknown_${unknownKeys}`] = placeholder;
		}
	}
	return result;
}

/** Same type, no content. */
function placeholderFor(value: unknown): unknown {
	if (value === null || value === undefined) return null;
	if (Array.isArray(value)) return [];
	if (typeof value === "string") return REDACTED;
	if (typeof value === "number") return 0;
	if (typeof value === "boolean") return false;
	return {};
}
