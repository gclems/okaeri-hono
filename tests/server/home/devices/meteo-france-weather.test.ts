import { expect, it, vi } from "vitest";
import { weatherCondition } from "#shared/devices.ts";
import {
	createHomeState,
	type Forecasts,
} from "../../../../server/home/home-state.ts";
import { entity, hueDevice, stateOf } from "../create-home.ts";
import { samples } from "../sample-home.ts";
import { projectSample, projectSilent } from "./project-sample.ts";

const noForecast = {
	minTemperature: null,
	maxTemperature: null,
	hourlyForecasts: [],
	dailyForecasts: [],
};
const full = {
	type: "weather",
	id: "weather",
	name: "Ville inventée",
	roomId: null,
	condition: "partlycloudy",
	temperature: { value: 11.4, unit: "°C" },
	humidity: { value: 71, unit: "%" },
	pressure: { value: 1019.6, unit: "hPa" },
	windSpeed: { value: 18, unit: "km/h" },
	windGust: { value: 36, unit: "km/h" },
	precipitation: { value: 1.2, unit: "mm" },
	cloudCover: 40,
	freezeChance: 0,
	rainChance: 30,
	snowChance: 5,
	uvIndex: 3,
	alert: {
		level: "orange",
		risks: [
			{ name: "Vent violent", level: "yellow" },
			{ name: "Orages", level: "orange" },
			{ name: "Inondation", level: "green" },
		],
	},
	...noForecast,
};
const unknown = {
	condition: null,
	temperature: null,
	humidity: null,
	pressure: null,
	windSpeed: null,
	windGust: null,
	precipitation: null,
	cloudCover: null,
	freezeChance: null,
	rainChance: null,
	snowChance: null,
	uvIndex: null,
	alert: null,
};
const forecasts: Forecasts = {
	minTemperature: { value: 4, unit: "°C" },
	maxTemperature: { value: 12, unit: "°C" },
	hourlyForecasts: [
		{
			at: "2027-01-15T13:00:00.000Z",
			condition: "rainy",
			temperature: { value: 10, unit: "°C" },
			humidity: 80,
		},
	],
	dailyForecasts: [
		{
			date: "2027-01-15",
			condition: null,
			temperature: { value: 12, unit: "°C" },
			lowTemperature: { value: 4, unit: "°C" },
			humidity: null,
		},
	],
};

it("describes the weather", () => {
	expect(projectSample("weather")).toEqual(full);
	expect(projectSample("weather", { duplicate: "_2" })).toEqual(full);
});

it.each([{ manufacturer: "Météo" }, { model: "Météo-France" }])(
	"ignores another device: %j",
	(other) => {
		expect(projectSample("weather", other)).toBeNull();
	},
);

it.each(["unavailable", "unknown", "", "beau temps"])(
	"C8: a value at %j is not known",
	(value) => {
		expect(projectSilent("weather", value)).toEqual({ ...full, ...unknown });
	},
);

it("keeps the other values when entities are missing", () => {
	const missing = ["_humidity", "_uv", "_weather_alert", "weather.ville"];
	expect(
		projectSample("weather", {
			missing: [...missing, "weather.ville_inventee"],
		}),
	).toEqual({
		...full,
		condition: null,
		humidity: null,
		uvIndex: null,
		alert: null,
	});
});

it.each(weatherCondition.options)("knows the condition %s", (condition) => {
	expect(
		projectSample("weather", {
			values: { "weather.ville_inventee": condition },
		}),
	).toMatchObject({ condition });
});

it("is not misled by an entity with a longer name", () => {
	const { device } = samples.weather;
	const home = createHomeState();
	home.setDevices([device]);
	const values = {
		"sensor.ville_apparent_temperature": "1",
		"sensor.ville_temperature": "2",
		"sensor.ville_precipitation": "3",
		"binary_sensor.ville_humidity": "4",
	};
	home.setEntities(Object.keys(values).map((id) => entity(id, device.id)));
	home.setStates(Object.entries(values).map(([id, v]) => stateOf(id, v)));
	expect(home.snapshot().devices).toMatchObject([
		{
			temperature: { value: 2, unit: null },
			precipitation: null,
			humidity: null,
		},
	]);
});

it.each([
	// A level that is not known does not hide the risks.
	["?", { Orages: "Rouge" }, null, [{ name: "Orages", level: "red" }]],
	["Jaune", { Orages: "rouge", Canicule: 3 }, "yellow", []],
	["Vert", {}, "green", []],
	["Orange", {}, "orange", []],
	["Rouge", {}, "red", []],
	// As recent versions of Home Assistant write it.
	["green", {}, "green", []],
	["yellow", {}, "yellow", []],
	["orange", {}, "orange", []],
	["red", { Orages: "Rouge" }, "red", [{ name: "Orages", level: "red" }]],
])("reads the alert %s %j", (value, attributes, level, risks) => {
	expect(
		projectSample("weather", {
			values: { _weather_alert: [value, attributes] },
		}),
	).toMatchObject({ alert: { level, risks } });
});

it("C5: shows the forecasts it is given, whichever comes first", () => {
	expect(projectSample("weather", { forecasts })).toEqual({
		...full,
		...forecasts,
	});
	const home = createHomeState();
	home.setForecasts("weather", forecasts);
	expect(home.snapshot().devices).toEqual([]);
	home.setDevices([samples.weather.device]);
	expect(home.snapshot().devices).toMatchObject([forecasts]);

	const listener = vi.fn();
	home.subscribe(listener);
	home.setForecasts("weather", structuredClone(forecasts));
	expect(listener).not.toHaveBeenCalled();
	home.setForecasts("weather", noForecast);
	expect(listener).toHaveBeenCalledOnce();
	// The state of another device never brings them back.
	expect(home.snapshot().devices).toMatchObject([noForecast]);
});

it("tells which entities can give forecasts", () => {
	const { device, states } = samples.weather;
	const home = createHomeState();
	home.setDevices([device, hueDevice("other")]);
	home.setEntities([
		...Object.keys(states).map((id) => entity(id, device.id)),
		entity("weather.other", "other"),
	]);
	const source = { deviceId: "weather", entityId: "weather.ville_inventee" };
	expect(home.forecastSources()).toEqual([
		{ ...source, temperatureUnit: null },
	]);
	home.setState(stateOf(source.entityId, "fog", { temperature_unit: "°F" }));
	expect(home.forecastSources()).toEqual([
		{ ...source, temperatureUnit: "°F" },
	]);
});
