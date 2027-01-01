import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHomeState } from "../../../server/home/home-state.ts";
import {
	type HomeAssistant,
	startHomeAssistant,
} from "../../../server/home-assistant/client.ts";
import { defaultTimings } from "../../../server/home-assistant/timings.ts";
import { FakeHomeAssistant, TOKEN } from "./fake-home-assistant.ts";

const ENTITY = "weather.ville_inventee";
const hour = {
	datetime: "2027-01-15T13:00:00+00:00",
	condition: "rainy",
	temperature: 9.5,
	humidity: 80,
	precipitation: 0.4,
	wind_speed: 12,
};

let fake: FakeHomeAssistant;
let client: HomeAssistant;
let home: ReturnType<typeof createHomeState>;
const log = { info: vi.fn(), error: vi.fn() };

beforeEach(async () => {
	log.error.mockClear();
	fake = new FakeHomeAssistant();
	await fake.start();
	home = createHomeState();
	client = startHomeAssistant({
		url: fake.url,
		token: TOKEN,
		home,
		log,
		timings: { ...defaultTimings, coalesceMs: 1, answerTimeoutMs: 200 },
	});
	await vi.waitFor(() => expect(home.isConnected()).toBe(true));
});

afterEach(async () => {
	await client.stop();
	await fake.stop();
});

it("reads forecasts, without sending any command", async () => {
	fake.forecasts.hourly = [hour];
	fake.forecasts.daily = [
		{ ...hour, datetime: "2027-01-15T01:00:00+01:00", templow: 4 },
	];
	const common = { condition: "rainy", temperature: 9.5, humidity: 80 };
	expect(await client.readForecasts(ENTITY, "hourly")).toEqual([
		{ at: new Date("2027-01-15T13:00Z"), ...common, lowTemperature: null },
	]);
	expect(await client.readForecasts(ENTITY, "daily")).toEqual([
		{ at: new Date("2027-01-15T00:00Z"), ...common, lowTemperature: 4 },
	]);
	expect(fake.forecastReads).toEqual([
		{ entityId: ENTITY, kind: "hourly" },
		{ entityId: ENTITY, kind: "daily" },
	]);
	expect(fake.serviceCalls).toEqual([]);
	expect(log.error).not.toHaveBeenCalled();
});

it("leaves malformed forecasts out, and keeps the others", async () => {
	fake.forecasts.hourly = [
		null,
		{ ...hour, datetime: "2027-01-15T13:00:00" },
		{ ...hour, temperature: "9" },
		{ datetime: hour.datetime, condition: "beau", humidity: 101 },
		{ datetime: hour.datetime },
	];
	const empty = {
		at: new Date(hour.datetime),
		condition: null,
		temperature: null,
		lowTemperature: null,
		humidity: null,
	};
	expect(await client.readForecasts(ENTITY, "hourly")).toEqual([empty, empty]);
	expect(log.error).toHaveBeenCalledExactlyOnceWith(
		"Malformed forecasts ignored",
		expect.any(String),
		{ kind: "hourly", ignored: 3 },
	);
});

it("fails when every forecast is malformed", async () => {
	fake.forecasts.hourly = [null, { ...hour, datetime: "tomorrow" }];
	await expect(client.readForecasts(ENTITY, "hourly")).rejects.toThrow(
		"Every forecast is malformed",
	);
	fake.forecasts.hourly = [];
	expect(await client.readForecasts(ENTITY, "hourly")).toEqual([]);
});

it("fails when Home Assistant has nothing to tell, or never answers", async () => {
	fake.forecasts.hourly = null;
	const read = () => client.readForecasts(ENTITY, "hourly");
	await expect(read()).rejects.toThrow("list");
	fake.onForecasts = () => false;
	await expect(read()).rejects.toThrow("in time");
});

it("F10: reads nothing while disconnected, nor later", async () => {
	fake.onForecasts = () => false;
	const pending = client.readForecasts(ENTITY, "daily");
	await vi.waitFor(() => expect(fake.forecastReads).toHaveLength(1));
	const lost = expect(pending).rejects.toThrow("connection lost");
	await fake.stop();
	await lost;
	await expect(client.readForecasts(ENTITY, "daily")).rejects.toThrow(
		"disconnected",
	);
	await fake.start();
	await vi.waitFor(() => expect(home.isConnected()).toBe(true), 5_000);
	expect(fake.forecastReads).toHaveLength(1);
});
