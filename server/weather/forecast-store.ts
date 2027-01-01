import { lt, sql } from "drizzle-orm";
import { type HourlyForecast, weatherCondition } from "#shared/devices.ts";
import type { Queries } from "../db/database.ts";
import { hourlyForecasts } from "../db/schema.ts";

export type ForecastStore = {
	read: () => (HourlyForecast & { deviceId: string })[];
	save: (deviceId: string, forecasts: HourlyForecast[]) => void;
	/** Forgets the hours before this one. */
	purge: (before: Date) => void;
};

/**
 * Remembers hourly forecasts, because Home Assistant never gives past hours
 * again. Every function can throw.
 */
export const createForecastStore = (queries: Queries): ForecastStore => ({
	read: () =>
		queries
			.select()
			.from(hourlyForecasts)
			.all()
			.map(({ condition, temperature, temperatureUnit, ...row }) => ({
				...row,
				condition: weatherCondition.safeParse(condition).data ?? null,
				temperature:
					temperature === null
						? null
						: { value: temperature, unit: temperatureUnit },
			})),
	save: (deviceId, forecasts) => {
		if (forecasts.length === 0) return;
		queries
			.insert(hourlyForecasts)
			.values(
				forecasts.map(({ at, condition, temperature, humidity }) => ({
					deviceId,
					at,
					condition,
					temperature: temperature?.value ?? null,
					temperatureUnit: temperature?.unit ?? null,
					humidity,
				})),
			)
			.onConflictDoUpdate({
				target: [hourlyForecasts.deviceId, hourlyForecasts.at],
				set: {
					condition: sql`excluded.condition`,
					temperature: sql`excluded.temperature`,
					temperatureUnit: sql`excluded.temperature_unit`,
					humidity: sql`excluded.humidity`,
				},
			})
			.run();
	},
	purge: (before) => {
		queries
			.delete(hourlyForecasts)
			.where(lt(hourlyForecasts.at, before.toISOString()))
			.run();
	},
});
