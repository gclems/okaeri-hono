import { describe, expect, it } from "vitest";
import {
	type DailyForecast,
	type HourlyForecast,
	type Weather,
	weatherCondition,
} from "#shared/devices.ts";
import {
	formatFullDate,
	formatShortDate,
	formatTime,
	formatWeekday,
} from "./dates.ts";
import {
	activeRisks,
	backgroundFor,
	dinosaurAt,
	hourOf,
	nextDays,
	upcomingHours,
} from "./weather.ts";

const HOUR_MS = 3_600_000;

const hours = (from: string, count: number): HourlyForecast[] =>
	Array.from({ length: count }, (_, index) => ({
		at: new Date(Date.parse(from) + index * HOUR_MS).toISOString(),
		condition: null,
		temperature: null,
		humidity: null,
	}));

const day = (date: string): DailyForecast => ({
	date,
	condition: null,
	temperature: null,
	lowTemperature: null,
	humidity: null,
});

describe("F14: hours from the current one to the end of tomorrow in Paris", () => {
	it.each([
		// Now, then how many hours are left today and tomorrow.
		["2027-01-15T12:59:59Z", "2027-01-15", 11, "2027-01-16", 24],
		["2027-01-15T22:30:00Z", "2027-01-15", 1, "2027-01-16", 24],
		["2027-01-15T23:00:00Z", "2027-01-16", 24, "2027-01-17", 24],
		["2027-07-15T21:59:59Z", "2027-07-15", 1, "2027-07-16", 24],
		["2027-07-15T22:00:00Z", "2027-07-16", 24, "2027-07-17", 24],
		// The days when clocks go forward, then back.
		["2027-03-27T12:00:00Z", "2027-03-27", 11, "2027-03-28", 23],
		["2027-10-30T12:00:00Z", "2027-10-30", 10, "2027-10-31", 25],
		["2027-10-31T00:30:00Z", "2027-10-31", 23, "2027-11-01", 24],
	])("at %s", (now, today, left, tomorrow, whole) => {
		const midnight = `${now.slice(0, 10)}T00:00:00Z`;
		const currentHour = hourOf(new Date(now));
		const days = upcomingHours(hours(midnight, 96).toReversed(), currentHour);
		expect(days.map(({ date, hours }) => [date, hours.length])).toEqual([
			[today, left],
			[tomorrow, whole],
		]);
		expect(Date.parse(days[0]?.hours[0]?.at ?? "")).toBe(currentHour);
	});

	it("leaves out a day without any hour", () => {
		const now = hourOf(new Date("2027-01-15T12:00:00Z"));
		expect(upcomingHours([], now)).toEqual([]);
		expect(upcomingHours(hours("2027-01-16T12:00:00Z", 1), now)).toMatchObject([
			{ date: "2027-01-16" },
		]);
	});
});

it("gives the days after today, in order", () => {
	const days = ["2027-01-17", "2027-01-15", "2027-01-16", "2027-02-01"];
	expect(nextDays(days.map(day), "2027-01-15").map(({ date }) => date)).toEqual(
		["2027-01-16", "2027-01-17", "2027-02-01"],
	);
});

it.each([
	[-4, "cold"],
	[7, "cold"],
	[7.1, "cosy"],
	[12, "cosy"],
	[12.1, null],
	[27.9, null],
	[28, "sleeping"],
	[35, "sleeping"],
	[35.1, null],
	[0, "cold"],
	// In Laravel, an unknown temperature counted as 0.
	[null, null],
])("at %s degrees, the dinosaur is %s", (temperature, dinosaur) => {
	expect(dinosaurAt(temperature)).toBe(dinosaur);
});

it("shows risks above green, the worst first", () => {
	const risks = (alert: Weather["alert"]) =>
		activeRisks(alert).map(({ name, level }) => `${name} ${level}`);
	const all = [
		{ name: "Inondation", level: "green" as const },
		{ name: "Vent violent", level: "yellow" as const },
		{ name: "Canicule", level: "red" as const },
		{ name: "Orages", level: "orange" as const },
	];
	expect(risks({ level: "red", risks: all })).toEqual([
		"Canicule red",
		"Orages orange",
		"Vent violent yellow",
	]);
	// The risks matter more than a level that is not known.
	expect(risks({ level: null, risks: all })).toHaveLength(3);
	expect(risks({ level: "orange", risks: [] })).toEqual(["Vigilance orange"]);
	expect(risks({ level: "green", risks: all.slice(0, 1) })).toEqual([]);
	expect(risks(null)).toEqual([]);
});

it("chooses the background", () => {
	expect(backgroundFor("partlycloudy", "day")).toBe("partly-cloudy-day");
	expect(backgroundFor("clear-night", "night")).toBe("sunny-night");
	expect(backgroundFor("hail", "night")).toBe("storm-night");
	expect(backgroundFor(null, "night")).toBe("sunny-day");
	const names = weatherCondition.options.flatMap((condition) => [
		backgroundFor(condition, "day"),
		backgroundFor(condition, "night"),
	]);
	expect(new Set(names).size).toBe(12);
});

it("writes dates in French, as in Paris", () => {
	const text = (value: string) => value.replaceAll(/\s/g, " ");
	const summer = new Date("2027-07-14T22:05:00Z");
	expect(formatTime(summer)).toBe("00:05");
	expect(text(formatFullDate(summer))).toBe("jeu. 15 juil. 2027");
	expect(formatTime(new Date("2027-01-15T12:00:00Z"))).toBe("13:00");
	expect(formatWeekday("2027-01-15")).toBe("ven.");
	expect(text(formatShortDate("2027-01-15"))).toBe("ven. 15/01");
});
