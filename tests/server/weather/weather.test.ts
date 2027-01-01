import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Weather } from "#shared/devices.ts";
import { type Database, openDatabase } from "../../../server/db/database.ts";
import {
	createHomeState,
	type Forecast,
	type ForecastKind,
} from "../../../server/home/home-state.ts";
import { parisOffset } from "../../../server/lib/paris-clock.ts";
import {
	createForecastStore,
	type ForecastStore,
} from "../../../server/weather/forecast-store.ts";
import {
	startWeather,
	type WeatherOptions,
} from "../../../server/weather/weather.ts";
import { entity, stateOf } from "../home/create-home.ts";
import { samples } from "../home/sample-home.ts";

const { device } = samples.weather;
const ENTITY = "weather.ville_inventee";
const HOUR_MS = 3_600_000;

let database: Database;
let store: ForecastStore;
let stops: (() => void)[];
const log = { info: vi.fn(), error: vi.fn() };

beforeEach(() => {
	database = openDatabase(":memory:");
	store = createForecastStore(database.queries);
	stops = [];
	log.error.mockClear();
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
});

afterEach(() => {
	for (const stop of stops) stop();
	database.close();
	vi.useRealTimers();
});

const forecast = (at: string, temperature: number, low?: number): Forecast => ({
	at: new Date(at),
	condition: "cloudy",
	temperature,
	lowTemperature: low ?? null,
	humidity: 50,
});

/** Hours from an instant, whose temperature is their rank. */
const hours = (from: string, count: number): Forecast[] =>
	Array.from({ length: count }, (_, index) =>
		forecast(new Date(Date.parse(from) + index * HOUR_MS).toISOString(), index),
	);

/** A home with a weather device, and the forecasts Home Assistant would give. */
function start(
	given: Partial<Record<ForecastKind, Forecast[]>> = {},
	options: Partial<WeatherOptions> = {},
) {
	const home = createHomeState();
	const readForecasts = vi.fn(
		async (_: string, kind: ForecastKind): Promise<Forecast[]> =>
			given[kind] ?? [],
	);
	stops.push(startWeather({ home, readForecasts, store, log, ...options }));
	home.setDevices([device]);
	home.setEntities([entity(ENTITY, device.id)]);
	home.setStates([stateOf(ENTITY, "cloudy", { temperature_unit: "°C" })]);
	const weather = () => home.snapshot().devices[0] as Weather;
	return {
		home,
		readForecasts,
		weather,
		hoursOf: () => weather().hourlyForecasts.map(({ at }) => at.slice(0, 13)),
		loaded: () =>
			vi.waitFor(() => {
				expect(readForecasts).toHaveBeenCalledWith(ENTITY, "daily");
				expect(weather().hourlyForecasts.length).toBe(
					Math.min(given.hourly?.length ?? 0, 999),
				);
			}),
	};
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

it("asks once connected, then gives the forecasts to the home", async () => {
	vi.setSystemTime("2027-01-15T12:30:00Z");
	const { home, readForecasts, weather } = start({
		hourly: hours("2027-01-15T13:00Z", 2).toReversed(),
		daily: [
			forecast("2027-01-16T00:00Z", 9, 1),
			forecast("2027-01-15T00:00Z", 12, 4),
		],
	});
	await settle();
	expect(readForecasts).not.toHaveBeenCalled();
	home.setConnected(true);
	await settle();
	expect(readForecasts.mock.calls).toEqual([
		[ENTITY, "hourly"],
		[ENTITY, "daily"],
	]);
	const celsius = (value: number) => ({ value, unit: "°C" });
	const common = { condition: "cloudy", humidity: 50 };
	expect(weather()).toMatchObject({
		minTemperature: celsius(4),
		maxTemperature: celsius(12),
		hourlyForecasts: [
			{
				...common,
				at: "2027-01-15T13:00:00.000Z",
				temperature: celsius(0),
			},
			{
				...common,
				at: "2027-01-15T14:00:00.000Z",
				temperature: celsius(1),
			},
		],
		dailyForecasts: [
			{ ...common, date: "2027-01-15", lowTemperature: celsius(4) },
			{ ...common, date: "2027-01-16", lowTemperature: celsius(1) },
		],
	});
});

it("keeps the past hours of the day after a restart, and no daily forecast", async () => {
	vi.setSystemTime("2027-01-15T08:30:00Z");
	const daily = [forecast("2027-01-15T00:00Z", 12, 4)];
	const first = start({ hourly: hours("2027-01-15T09:00Z", 3), daily });
	first.home.setConnected(true);
	await first.loaded();
	for (const stop of stops.splice(0)) stop();

	// Later, Home Assistant no longer tells about 9:00 and 10:00.
	vi.setSystemTime("2027-01-15T10:30:00Z");
	const second = start({ hourly: [forecast("2027-01-15T11:00Z", 20)] });
	expect(second.hoursOf()).toEqual([
		"2027-01-15T09",
		"2027-01-15T10",
		"2027-01-15T11",
	]);
	expect(second.weather()).toMatchObject({
		minTemperature: null,
		maxTemperature: null,
		dailyForecasts: [],
	});
	second.home.setConnected(true);
	await settle();
	expect(
		second.weather().hourlyForecasts.map(({ temperature }) => temperature),
	).toEqual([0, 1, 20].map((value) => ({ value, unit: "°C" })));
	expect(store.read()).toHaveLength(3);
});

describe("F14: the day rolls at midnight in Paris", () => {
	it.each([
		["winter", "2027-01-15", "2027-01-15T23:00:00Z", 24],
		["summer", "2027-07-15", "2027-07-15T22:00:00Z", 24],
		["the day of 23 hours", "2027-03-28", "2027-03-28T22:00:00Z", 23],
		["the day of 25 hours", "2027-10-31", "2027-10-31T23:00:00Z", 25],
	])("in %s", async (_, today, midnight, length) => {
		const end = Date.parse(midnight);
		const beginning = new Date(end - length * HOUR_MS).toISOString();
		const tomorrow = new Date(end + 12 * HOUR_MS).toISOString();
		const offset = parisOffset(today);
		vi.setSystemTime(end - 5_000);
		const { home, weather, hoursOf, readForecasts } = start({
			// From the day before, to far after tomorrow.
			hourly: hours(new Date(end - 30 * HOUR_MS).toISOString(), 30 + 72),
			daily: [
				// Whether the provider means midnight in Paris or in UTC.
				forecast(`${today}T00:00:00${offset}`, 10, 1),
				forecast(tomorrow, 20, 2),
			],
		});
		home.setConnected(true);
		await settle();
		const calls = readForecasts.mock.calls.length;
		expect(weather()).toMatchObject({
			minTemperature: { value: 1 },
			maxTemperature: { value: 10 },
		});
		expect(weather().dailyForecasts).toHaveLength(2);
		expect(hoursOf()[0]).toBe(beginning.slice(0, 13));
		expect(hoursOf()).toHaveLength(length + 24);
		expect(store.read()).toHaveLength(length + 72);

		vi.advanceTimersByTime(15_000);
		expect(weather()).toMatchObject({
			minTemperature: { value: 2 },
			maxTemperature: { value: 20 },
		});
		expect(weather().dailyForecasts).toHaveLength(1);
		expect(hoursOf()[0]).toBe(midnight.slice(0, 13));
		expect(hoursOf()).toHaveLength(48);
		expect(store.read()).toHaveLength(72);
		// Without asking anything.
		expect(readForecasts).toHaveBeenCalledTimes(calls);
	});

	it("forgets at startup what the last run knew of other days", () => {
		vi.setSystemTime("2027-01-15T12:00:00Z");
		const old = { condition: null, temperature: null, humidity: null };
		store.save(device.id, [
			{ at: "2027-01-14T22:00:00.000Z", ...old },
			{ at: "2027-01-14T23:00:00.000Z", ...old },
		]);
		expect(start().hoursOf()).toEqual(["2027-01-14T23"]);
		expect(store.read()).toHaveLength(1);
	});
});

it("keeps today when the provider no longer tells about it", async () => {
	vi.setSystemTime("2027-01-15T20:00:00Z");
	const given = {
		daily: [
			forecast("2027-01-15T00:00Z", 12, 4),
			forecast("2027-01-20T00:00Z", 8, 3),
		],
	};
	const { home, weather } = start(given);
	home.setConnected(true);
	await settle();
	given.daily = [forecast("2027-01-16T00:00Z", 9, 1)];
	home.setConnected(false);
	home.setConnected(true);
	await settle();
	expect(weather()).toMatchObject({ maxTemperature: { value: 12 } });
	expect(weather().dailyForecasts.map(({ date }) => date)).toEqual([
		"2027-01-15",
		"2027-01-16",
	]);
});

it("asks again after a while, more and more slowly on failure", async () => {
	const readForecasts = vi.fn(async () => {
		throw new Error("refused");
	});
	const { home } = start(
		{},
		{
			readForecasts,
			timings: {
				hourlyMs: 60_000,
				dailyMs: 60_000,
				retryMinMs: 10,
				retryMaxMs: 40,
			},
		},
	);
	home.setConnected(true);
	await vi.waitFor(() =>
		expect(readForecasts.mock.calls.length).toBeGreaterThan(8),
	);
	// Once for each kind.
	expect(log.error).toHaveBeenCalledTimes(2);

	readForecasts.mockResolvedValue([] as never);
	await settle();
	await settle();
	await settle();
	const calls = readForecasts.mock.calls.length;
	await settle();
	expect(readForecasts).toHaveBeenCalledTimes(calls);
});

it("keeps the previous forecasts when a later reading fails", async () => {
	vi.setSystemTime("2027-01-15T12:30:00Z");
	const { home, readForecasts, weather, loaded } = start({
		hourly: hours("2027-01-15T13:00Z", 2),
		daily: [forecast("2027-01-15T00:00Z", 12, 4)],
	});
	home.setConnected(true);
	await loaded();
	await settle();
	const before = weather();
	readForecasts.mockRejectedValue(new Error("Every forecast is malformed"));
	home.setConnected(false);
	home.setConnected(true);
	await settle();
	expect(log.error).toHaveBeenCalledTimes(2);
	expect(weather()).toEqual(before);
});

it("asks at each connection, at a regular pace, and never in between", async () => {
	const { home, readForecasts } = start(
		{},
		{
			timings: {
				hourlyMs: 15,
				dailyMs: 60_000,
				retryMinMs: 5,
				retryMaxMs: 5,
			},
		},
	);
	const count = (wanted: ForecastKind) =>
		readForecasts.mock.calls.filter(([, kind]) => kind === wanted).length;
	home.setConnected(true);
	await vi.waitFor(() => expect(count("hourly")).toBeGreaterThan(3));
	expect(count("daily")).toBe(1);

	home.setConnected(false);
	const calls = readForecasts.mock.calls.length;
	await settle();
	await settle();
	expect(readForecasts).toHaveBeenCalledTimes(calls);
	home.setConnected(true);
	await vi.waitFor(() => expect(count("daily")).toBe(2));
});

it("ignores an answer that outlives its connection", async () => {
	vi.setSystemTime("2027-01-15T12:30:00Z");
	let answer = (_: Forecast[]) => {};
	const { home, weather } = start(
		{},
		{
			readForecasts: () =>
				new Promise((resolve) => {
					answer = resolve;
				}),
		},
	);
	home.setConnected(true);
	home.setConnected(false);
	answer([forecast("2027-01-15T00:00Z", 12, 4)]);
	await settle();
	expect(weather()).toMatchObject({ hourlyForecasts: [], dailyForecasts: [] });
});

it("also asks for a device added while connected", async () => {
	vi.setSystemTime("2027-01-15T12:30:00Z");
	const { home, readForecasts } = start();
	home.setDevices([]);
	home.setConnected(true);
	await settle();
	expect(readForecasts).not.toHaveBeenCalled();
	home.setDevices([device]);
	await settle();
	expect(readForecasts).toHaveBeenCalledTimes(2);
	home.setState(stateOf(ENTITY, "sunny"));
	await settle();
	expect(readForecasts).toHaveBeenCalledTimes(2);
});

it("goes on from memory when the database fails", async () => {
	vi.setSystemTime("2027-01-15T12:30:00Z");
	const broken = openDatabase(":memory:");
	const { home, loaded, hoursOf } = start(
		{ hourly: hours("2027-01-15T13:00Z", 2) },
		{ store: createForecastStore(broken.queries) },
	);
	broken.close();
	home.setConnected(true);
	await loaded();
	expect(hoursOf()).toEqual(["2027-01-15T13", "2027-01-15T14"]);
	expect(log.error).toHaveBeenCalledWith(
		"Forecasts not stored",
		expect.anything(),
	);

	// Even from the very beginning.
	start({}, { store: createForecastStore(broken.queries) });
});
