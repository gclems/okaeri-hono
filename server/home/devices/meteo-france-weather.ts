import type { AlertLevel, Weather } from "#shared/devices.ts";
import { alertLevel, weatherCondition } from "#shared/devices.ts";
import { defineDevice, type FoundEntity } from "./define-device.ts";
import {
	anyPrefix,
	byDomain,
	byDomainAndSuffix,
	percentage,
	sensor,
	stateOnly,
} from "./readers.ts";

const LEVELS = new Map<unknown, AlertLevel>([
	["Vert", "green"],
	["Jaune", "yellow"],
	["Orange", "orange"],
	["Rouge", "red"],
]);

// The alert is named after the department, and the others after the town.
const measure = (suffix: string) => anyPrefix(sensor(suffix));
const chance = (suffix: string) => anyPrefix(percentage("sensor", suffix));

/** Each risk is an attribute, among others that are not levels. */
const onlyRisks = (attributes: Record<string, unknown>) =>
	Object.fromEntries(
		Object.entries(attributes).filter(([, value]) => LEVELS.has(value)),
	);

export const meteoFranceWeather = defineDevice({
	matches: ({ manufacturer, model }) =>
		manufacturer === "Météo-France" && model === "Météo-France mobile API",

	entities: {
		condition: byDomain("weather"),
		temperature: measure("temperature"),
		humidity: measure("humidity"),
		pressure: measure("pressure"),
		windSpeed: measure("wind_speed"),
		windGust: measure("wind_gust"),
		precipitation: measure("daily_precipitation"),
		cloudCover: chance("cloud_cover"),
		freezeChance: chance("freeze_chance"),
		rainChance: chance("rain_chance"),
		snowChance: chance("snow_chance"),
		uv: stateOnly(measure("uv")),
		alert: anyPrefix(byDomainAndSuffix("sensor", "weather_alert", onlyRisks)),
	},

	project: (device, { condition, uv, alert, ...values }, forecasts) => ({
		type: "weather",
		id: device.id,
		name: device.name,
		roomId: device.areaId,
		...values,
		condition: weatherCondition.safeParse(condition?.value).data ?? null,
		uvIndex: uv?.value ?? null,
		alert: toAlert(alert),
		minTemperature: forecasts?.minTemperature ?? null,
		maxTemperature: forecasts?.maxTemperature ?? null,
		hourlyForecasts: forecasts?.hourlyForecasts ?? [],
		dailyForecasts: forecasts?.dailyForecasts ?? [],
	}),

	journal: [
		"condition",
		"temperature",
		"humidity",
		"pressure",
		"windSpeed",
		"windGust",
		"precipitation",
		"cloudCover",
		"freezeChance",
		"rainChance",
		"snowChance",
		"uv",
		"alert",
	],
});

function toAlert(entity: FoundEntity | null): Weather["alert"] {
	if (!entity) return null;
	const risks = Object.entries(onlyRisks(entity.attributes)).flatMap(
		([name, value]) => {
			const level = LEVELS.get(value);
			return level ? [{ name, level }] : [];
		},
	);
	// In English since recent versions of Home Assistant, unlike the risks.
	const level =
		LEVELS.get(entity.value) ?? alertLevel.safeParse(entity.value).data ?? null;
	return level || risks.length > 0 ? { level, risks } : null;
}
