import type {
	AlertLevel,
	DailyForecast,
	HourlyForecast,
	Weather,
	WeatherCondition,
} from "#shared/devices.ts";
import { addDays, parisDate } from "#shared/paris-date.ts";
import { type Home, selectDevices } from "../../live/select-devices.ts";
import type { Theme } from "../../styles/theme.ts";

const HOUR_MS = 3_600_000;

/** The only one displayed, as in Laravel. */
export const selectWeather = (home: Pick<Home, "devices">): Weather | null =>
	selectDevices("weather")(home)[0] ?? null;

/** Beginning of the hour. Paris is always a whole number of hours from UTC. */
export const hourOf = (instant: Date): number =>
	Math.floor(instant.getTime() / HOUR_MS) * HOUR_MS;

export type DayHours = { date: string; hours: HourlyForecast[] };

/** Hours from the current one to the end of tomorrow, by day in Paris (F14). */
export function upcomingHours(
	forecasts: HourlyForecast[],
	currentHour: number,
): DayHours[] {
	const today = parisDate(new Date(currentHour));
	return [today, addDays(today, 1)]
		.map((date) => ({
			date,
			hours: forecasts
				.filter(({ at }) => Date.parse(at) >= currentHour)
				.filter(({ at }) => parisDate(new Date(at)) === date)
				.toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at)),
		}))
		.filter(({ hours }) => hours.length > 0);
}

/** Days after today, in order. */
export const nextDays = (
	forecasts: DailyForecast[],
	today: string,
): DailyForecast[] =>
	forecasts
		.filter(({ date }) => date > today)
		.toSorted((a, b) => (a.date < b.date ? -1 : 1));

export type Dinosaur = "sleeping" | "cosy" | "cold";

/** None for a temperature that is not known, which is not 0 (C8). */
export function dinosaurAt(temperature: number | null): Dinosaur | null {
	if (temperature === null) return null;
	if (temperature <= 7) return "cold";
	if (temperature <= 12) return "cosy";
	return temperature >= 28 && temperature <= 35 ? "sleeping" : null;
}

export const levelLabels: Record<AlertLevel, string> = {
	green: "vert",
	yellow: "jaune",
	orange: "orange",
	red: "rouge",
};

const SEVERITY: AlertLevel[] = ["green", "yellow", "orange", "red"];
const severity = (level: AlertLevel) => SEVERITY.indexOf(level);

export type Risk = { name: string; level: AlertLevel };

/** Risks above green, the worst first. */
export function activeRisks(alert: Weather["alert"]): Risk[] {
	if (!alert) return [];
	const risks = alert.risks
		.filter(({ level }) => level !== "green")
		.toSorted((a, b) => severity(b.level) - severity(a.level));
	// An alert whose risks cannot be read is still one.
	return risks.length === 0 && alert.level && alert.level !== "green"
		? [{ name: "Vigilance", level: alert.level }]
		: risks;
}

type Scene = "sunny" | "partly-cloudy" | "cloudy" | "rainy" | "storm" | "snowy";
export type BackgroundName = `${Scene}-${Theme}`;

const scenes: Record<WeatherCondition, Scene> = {
	sunny: "sunny",
	"clear-night": "sunny",
	partlycloudy: "partly-cloudy",
	cloudy: "cloudy",
	fog: "cloudy",
	windy: "cloudy",
	"windy-variant": "cloudy",
	rainy: "rainy",
	pouring: "rainy",
	lightning: "storm",
	"lightning-rainy": "storm",
	hail: "storm",
	snowy: "snowy",
	"snowy-rainy": "snowy",
	exceptional: "storm",
};

/** When the condition is not known, a sunny day, even at night. */
export const backgroundFor = (
	condition: WeatherCondition | null,
	theme: Theme,
): BackgroundName =>
	condition ? `${scenes[condition]}-${theme}` : "sunny-day";
