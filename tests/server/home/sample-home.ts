import type { HomeDevice } from "../../../server/home/home-state.ts";
import type { RawHome } from "../../../server/home-assistant/anonymise.ts";
import { entity, hueDevice, stateOf } from "./create-home.ts";

/** Value of an entity, with its unit or its attributes. */
export type Sample =
	| string
	| null
	| [value: string | null, unitOrAttributes: string | Record<string, unknown>];

export const toState = (entityId: string, sample: Sample) => {
	const [value, more = {}] = Array.isArray(sample) ? sample : [sample];
	return stateOf(
		entityId,
		value,
		typeof more === "string" ? { unit_of_measurement: more } : more,
	);
};

/** One device of each kind. Everything here is invented. */
export const samples = {
	light_bulb: {
		device: hueDevice("bulb", {
			name: "Lampadaire",
			areaId: "salon",
			manufacturer: "Signify Netherlands B.V.",
			model: "LCA001",
		}),
		states: {
			"light.lampadaire": [
				"on",
				{
					brightness: 180,
					rgb_color: [255, 190, 110],
					supported_color_modes: ["color_temp", "xy"],
				},
			],
			"sensor.lampadaire_signal": "70",
		},
	},
	dimmer: {
		device: hueDevice("dimmer", {
			name: "Variateur du salon",
			areaId: "salon",
			manufacturer: "Signify Netherlands B.V.",
			model: "RWL022",
		}),
		states: {
			"event.variateur_bouton_1": "unknown",
			"event.variateur_bouton_2": "unknown",
			"sensor.variateur_batterie": ["18", "%"],
		},
	},
	button: {
		device: hueDevice("button", {
			name: "Bouton de l’entrée",
			areaId: "entree",
			manufacturer: "Signify Netherlands B.V.",
			model: "ROM001",
		}),
		states: {
			"event.bouton_bouton": "unknown",
			"sensor.bouton_batterie": ["5", "%"],
		},
	},
	climate_sensor: {
		device: hueDevice("climate", {
			name: "Climat du salon",
			areaId: "salon",
			manufacturer: "LUMI",
			model: "lumi.sensor_ht.agl02",
		}),
		states: {
			"button.climat_salon_identifier": "unknown",
			"sensor.climat_salon_temperature": ["21.37", "°C"],
			"sensor.climat_salon_humidite": ["48.2", "%"],
			"sensor.climat_salon_pression": ["1013.4", "hPa"],
			"sensor.climat_salon_batterie": ["87", "%"],
		},
	},
	electricity_meter: {
		device: hueDevice("meter", {
			name: "Compteur",
			areaId: null,
			manufacturer: "LiXee",
			model: "ZLinky_TIC",
		}),
		states: {
			"button.lixee_zlinky_tic_identifier": "unknown",
			"sensor.lixee_zlinky_tic_consommation": ["8167.493", "kWh"],
			"sensor.lixee_zlinky_tic_consommation_tranche_1": ["1", "kWh"],
			"sensor.lixee_zlinky_tic_consommation_tranche_2": ["2", "kWh"],
			"sensor.lixee_zlinky_tic_consommation_tranche_3": ["3", "kWh"],
			"sensor.lixee_zlinky_tic_consommation_tranche_4": ["4", "kWh"],
			"sensor.lixee_zlinky_tic_consommation_tranche_5": ["5", "kWh"],
			"sensor.lixee_zlinky_tic_consommation_tranche_6": ["6", "kWh"],
			"sensor.lixee_zlinky_tic_cumul_recu": ["0.0", "kWh"],
			"sensor.lixee_zlinky_tic_puissance": ["250.0", "W"],
			"sensor.lixee_zlinky_tic_puissance_phase_b": ["0.0", "W"],
			"sensor.lixee_zlinky_tic_puissance_totale": ["251.0", "W"],
			"sensor.lixee_zlinky_tic_puissance_apparente": ["1860.0", "VA"],
			"sensor.lixee_zlinky_tic_courant": ["8", "A"],
			"sensor.lixee_zlinky_tic_courant_phase_b": ["9", "A"],
			"sensor.lixee_zlinky_tic_courant_phase_c": ["10", "A"],
			"sensor.lixee_zlinky_tic_tension": ["231", "V"],
			"sensor.lixee_zlinky_tic_tension_phase_b": ["232", "V"],
			"sensor.lixee_zlinky_tic_tension_phase_c": ["233", "V"],
		},
	},
	car: {
		device: hueDevice("car", {
			name: "renault 4",
			areaId: null,
			manufacturer: "Renault",
			model: "R4 e-tech",
		}),
		states: {
			"binary_sensor.r4_hayon": "off",
			"sensor.r4_batterie": ["64", "%"],
			"number.r4_niveau_de_charge_cible": ["80", "%"],
			"sensor.r4_autonomie_de_la_batterie": ["243", "km"],
			"sensor.r4_kilometrage": ["12345", "km"],
			"sensor.r4_etat_du_branchement": "plugged",
			"sensor.r4_etat_de_charge": "charge_in_progress",
			"sensor.r4_temps_de_charge_restant": ["125", "min"],
			"device_tracker.r4_localisation": [
				"not_home",
				{ latitude: 45, longitude: 3, source_type: "gps" },
			],
		},
	},
	weather: {
		device: hueDevice("weather", {
			name: "Ville inventée",
			areaId: null,
			manufacturer: "Météo-France",
			model: "Météo-France mobile API",
			isVirtual: true,
		}),
		states: {
			"weather.ville_inventee": [
				"partlycloudy",
				{ temperature: 11, temperature_unit: "°C", humidity: 71 },
			],
			"sensor.ville_inventee_temperature": ["11.4", "°C"],
			"sensor.ville_inventee_humidity": ["71", "%"],
			"sensor.ville_inventee_pressure": ["1019.6", "hPa"],
			"sensor.ville_inventee_wind_speed": ["18", "km/h"],
			"sensor.ville_inventee_wind_gust": ["36", "km/h"],
			"sensor.ville_inventee_daily_precipitation": ["1.2", "mm"],
			"sensor.ville_inventee_cloud_cover": ["40", "%"],
			"sensor.ville_inventee_freeze_chance": ["0", "%"],
			"sensor.ville_inventee_rain_chance": ["30", "%"],
			"sensor.ville_inventee_snow_chance": ["5", "%"],
			"sensor.ville_inventee_uv": ["3", "UV index"],
			"sensor.ville_inventee_next_rain": "unknown",
			// Named after the department: no prefix is shared by all entities.
			"sensor.00_weather_alert": [
				"Orange",
				{
					attribution: "Invented",
					"Vent violent": "Jaune",
					Orages: "Orange",
					Inondation: "Vert",
				},
			],
		},
	},
	door_lock: {
		device: hueDevice("door", {
			name: "Porte",
			areaId: "entree",
			manufacturer: "Aqara",
			model: "Aqara Smart Lock U200",
		}),
		states: {
			"lock.porte": ["locked", { changed_by: "Keypad" }],
			"select.porte_mode_de_fonctionnement": "normal",
			"sensor.porte_batterie": ["66", "%"],
			"binary_sensor.porte_actionneur": "on",
			"binary_sensor.porte_batterie": "off",
		},
	},
} satisfies Record<
	string,
	{ device: HomeDevice; states: Record<string, Sample> }
>;

/** The whole invented home, as Okaeri reads it from Home Assistant. */
export function createSampleHome(): RawHome {
	const all = Object.values(samples);
	const noEntity = { temperatureEntityId: null, humidityEntityId: null };
	return {
		rooms: [
			{ id: "salon", name: "Salon", ...noEntity },
			{ id: "entree", name: "Entrée", ...noEntity },
		],
		devices: all.map(({ device }) => device),
		entities: all.flatMap(({ device, states }) =>
			Object.keys(states).map((id) => entity(id, device.id)),
		),
		states: all.flatMap(({ states }) =>
			Object.entries(states).map(([id, sample]) => toState(id, sample)),
		),
	};
}
