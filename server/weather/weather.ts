import { setTimeout as sleep } from "node:timers/promises";
import type {
	DailyForecast,
	HourlyForecast,
	Measurement,
} from "#shared/devices.ts";
import { addDays, parisDate } from "#shared/paris-date.ts";
import type { Forecast, ForecastKind, HomeState } from "../home/home-state.ts";
import type { Log } from "../lib/log.ts";
import { everyParisDay, startOfParisDay } from "../lib/paris-clock.ts";
import { waitBeforeRetry } from "../lib/retry.ts";
import type { ForecastStore } from "./forecast-store.ts";

const HOUR_MS = 3_600_000;

export const defaultTimings = {
	hourlyMs: HOUR_MS,
	dailyMs: 6 * HOUR_MS,
	retryMinMs: 10_000,
	retryMaxMs: HOUR_MS / 4,
};

export type WeatherOptions = {
	home: Pick<
		HomeState,
		"subscribe" | "isConnected" | "forecastSources" | "setForecasts"
	>;
	/** Asks Home Assistant. Rejects when it is disconnected. */
	readForecasts: (entityId: string, kind: ForecastKind) => Promise<Forecast[]>;
	store: ForecastStore;
	log: Log;
	now?: () => Date;
	timings?: typeof defaultTimings;
};

/** What is known of one device. Keys are `at` and `date`. */
type Known = {
	hourly: Map<string, HourlyForecast>;
	daily: Map<string, DailyForecast>;
};

/**
 * Gives `home` its forecasts (C5), and keeps them in line with the day in Paris
 * (F14). Returns how to stop.
 */
export function startWeather({
	home,
	readForecasts,
	store,
	log,
	now = () => new Date(),
	timings = defaultTimings,
}: WeatherOptions): () => void {
	const known = new Map<string, Known>();

	function knownOf(deviceId: string): Known {
		const found = known.get(deviceId) ?? {
			hourly: new Map(),
			daily: new Map(),
		};
		known.set(deviceId, found);
		return found;
	}

	/** The database only serves the next start: without it, all goes on. */
	function attempt(action: () => void): void {
		try {
			action();
		} catch (error) {
			log.error("Forecasts not stored", error);
		}
	}

	function forgetPastDays(): void {
		const today = parisDate(now());
		const midnight = startOfParisDay(today);
		for (const { hourly, daily } of known.values()) {
			for (const at of hourly.keys()) {
				if (at < midnight.toISOString()) hourly.delete(at);
			}
			for (const date of daily.keys()) if (date < today) daily.delete(date);
		}
		attempt(() => store.purge(midnight));
	}

	function publish(deviceId: string): void {
		const { hourly, daily } = knownOf(deviceId);
		const today = parisDate(now());
		const end = startOfParisDay(addDays(today, 2)).toISOString();
		home.setForecasts(deviceId, {
			minTemperature: daily.get(today)?.lowTemperature ?? null,
			maxTemperature: daily.get(today)?.temperature ?? null,
			hourlyForecasts: [...hourly.values()]
				.filter(({ at }) => at < end)
				.toSorted((a, b) => compare(a.at, b.at)),
			dailyForecasts: [...daily.values()].toSorted((a, b) =>
				compare(a.date, b.date),
			),
		});
	}

	function startDay(): void {
		forgetPastDays();
		for (const deviceId of known.keys()) publish(deviceId);
	}

	function receive(
		deviceId: string,
		kind: ForecastKind,
		unit: string | null,
		forecasts: Forecast[],
	): void {
		const device = knownOf(deviceId);
		const measure = (value: number | null): Measurement | null =>
			value === null ? null : { value, unit };
		const describe = ({ condition, temperature, humidity }: Forecast) => ({
			condition,
			temperature: measure(temperature),
			humidity,
		});
		if (kind === "hourly") {
			const hours = forecasts.map((forecast) => ({
				at: forecast.at.toISOString(),
				...describe(forecast),
			}));
			for (const hour of hours) device.hourly.set(hour.at, hour);
			attempt(() => store.save(deviceId, hours));
		} else {
			// Today stays known, even if the provider no longer tells about it.
			const today = device.daily.get(parisDate(now()));
			device.daily = new Map(today && [[today.date, today]]);
			for (const forecast of forecasts) {
				const date = parisDate(forecast.at);
				device.daily.set(date, {
					date,
					...describe(forecast),
					lowTemperature: measure(forecast.lowTemperature),
				});
			}
		}
		forgetPastDays();
		publish(deviceId);
	}

	/** Asks again and again, for as long as the connection and the device last. */
	async function follow(
		deviceId: string,
		kind: ForecastKind,
		signal: AbortSignal,
	): Promise<void> {
		const every = kind === "hourly" ? timings.hourlyMs : timings.dailyMs;
		let failures = 0;
		let lastFailure = "";
		while (!signal.aborted) {
			try {
				const source = home
					.forecastSources()
					.find((item) => item.deviceId === deviceId);
				if (source) {
					const forecasts = await readForecasts(source.entityId, kind);
					if (signal.aborted) return;
					receive(deviceId, kind, source.temperatureUnit, forecasts);
				}
				failures = 0;
				lastFailure = "";
			} catch (error) {
				if (signal.aborted) return;
				failures += 1;
				// Said once, not at every attempt.
				if (String(error) !== lastFailure) {
					log.error("Forecasts not loaded, retrying", error, { kind });
				}
				lastFailure = String(error);
			}
			const wait =
				failures === 0
					? every
					: waitBeforeRetry(failures, timings.retryMinMs, timings.retryMaxMs);
			await sleep(wait, undefined, { signal }).catch(() => {});
		}
	}

	/** Ends with the connection: nothing is asked while disconnected. */
	let connection = new AbortController();
	const followed = new Set<string>();

	function followSources(): void {
		for (const { deviceId } of home.forecastSources()) {
			if (followed.has(deviceId)) continue;
			followed.add(deviceId);
			void follow(deviceId, "hourly", connection.signal);
			void follow(deviceId, "daily", connection.signal);
		}
	}

	attempt(() => {
		for (const { deviceId, ...hour } of store.read()) {
			knownOf(deviceId).hourly.set(hour.at, hour);
		}
	});
	startDay();

	const unsubscribe = home.subscribe((change) => {
		if (change.type === "home-assistant.status") {
			connection.abort();
			followed.clear();
			if (!change.connected) return;
			connection = new AbortController();
			followSources();
		} else if (
			// Added while connected.
			change.type === "device.updated" &&
			change.device.type === "weather" &&
			home.isConnected()
		) {
			followSources();
		}
	});
	const stopDays = everyParisDay({ hour: 0, now }, startDay);

	return () => {
		connection.abort();
		unsubscribe();
		stopDays();
	};
}

const compare = (a: string, b: string) => (a < b ? -1 : Number(a > b));
