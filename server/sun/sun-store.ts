import { and, eq, ne, notInArray, or } from "drizzle-orm";
import type { SunPhase } from "#shared/sun.ts";
import type { Queries } from "../db/database.ts";
import { sunPhases } from "../db/schema.ts";
import type { Place } from "./met-norway.ts";

export type SunStore = {
	read: () => SunPhase[];
	save: (phase: SunPhase) => void;
	/** Forgets the other days, and the other places. */
	keepOnly: (dates: string[]) => void;
};

/** Remembers the phases of one place. Every function can throw. */
export function createSunStore(
	queries: Queries,
	{ latitude, longitude }: Place,
): SunStore {
	return {
		read: () =>
			queries
				.select()
				.from(sunPhases)
				.where(
					and(
						eq(sunPhases.latitude, latitude),
						eq(sunPhases.longitude, longitude),
					),
				)
				.all()
				.map((row) => ({
					date: row.date,
					sunrise: row.sunriseAt
						? { at: row.sunriseAt, azimuth: row.sunriseAzimuth }
						: null,
					sunset: row.sunsetAt
						? { at: row.sunsetAt, azimuth: row.sunsetAzimuth }
						: null,
					solarNoon: row.solarNoonAt
						? { at: row.solarNoonAt, elevation: row.solarNoonElevation }
						: null,
					solarMidnight: row.solarMidnightAt
						? { at: row.solarMidnightAt, elevation: row.solarMidnightElevation }
						: null,
				})),
		save: ({ date, sunrise, sunset, solarNoon, solarMidnight }) => {
			const values = {
				latitude,
				longitude,
				sunriseAt: sunrise?.at ?? null,
				sunriseAzimuth: sunrise?.azimuth ?? null,
				sunsetAt: sunset?.at ?? null,
				sunsetAzimuth: sunset?.azimuth ?? null,
				solarNoonAt: solarNoon?.at ?? null,
				solarNoonElevation: solarNoon?.elevation ?? null,
				solarMidnightAt: solarMidnight?.at ?? null,
				solarMidnightElevation: solarMidnight?.elevation ?? null,
			};
			queries
				.insert(sunPhases)
				.values({ date, ...values })
				.onConflictDoUpdate({ target: sunPhases.date, set: values })
				.run();
		},
		keepOnly: (dates) => {
			queries
				.delete(sunPhases)
				.where(
					or(
						notInArray(sunPhases.date, dates),
						ne(sunPhases.latitude, latitude),
						ne(sunPhases.longitude, longitude),
					),
				)
				.run();
		},
	};
}
