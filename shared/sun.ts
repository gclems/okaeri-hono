import { z } from "zod";

const at = z.iso.datetime();
/** In degrees. */
const angle = z.number().nullable();

/** One day in Paris. The sun does not rise nor set every day near the poles. */
export const sunPhase = z.object({
	date: z.iso.date(),
	sunrise: z.object({ at, azimuth: angle }).nullable(),
	sunset: z.object({ at, azimuth: angle }).nullable(),
	solarNoon: z.object({ at, elevation: angle }).nullable(),
	solarMidnight: z.object({ at, elevation: angle }).nullable(),
});

export type SunPhase = z.infer<typeof sunPhase>;
