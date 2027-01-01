import { z } from "zod";
import type { SunPhase } from "#shared/sun.ts";
import { parisOffset } from "../lib/paris-clock.ts";

export type Place = { latitude: number; longitude: number };

export type MetNorwayOptions = {
	url: string;
	/** MET Norway blocks who does not say who they are. */
	userAgent: string;
	place: Place;
	timeoutMs?: number;
};

/** MET Norway asks to stop, or to slow down. */
export class RefusedError extends Error {}

/** It answered, but not about this day. */
export class UnreadableError extends Error {}

const angle = z
	.number()
	.nullish()
	.transform((value) => value ?? null);

// As in "2027-01-31T08:12+01:00". Without an offset, it could be any hour.
const time = z
	.string()
	.regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(Z|[+-]\d\d:\d\d)$/)
	.transform((text, context) => {
		const date = new Date(text);
		if (!Number.isNaN(date.getTime())) return date.toISOString();
		context.addIssue({ code: "custom", message: "Expected a date" });
		return z.NEVER;
	})
	.nullish();

const answer = z.object({
	properties: z.object({
		sunrise: z.object({ time, azimuth: angle }).nullish(),
		sunset: z.object({ time, azimuth: angle }).nullish(),
		solarnoon: z.object({ time, disc_centre_elevation: angle }).nullish(),
		solarmidnight: z.object({ time, disc_centre_elevation: angle }).nullish(),
	}),
});

/** At most 4 decimals, as MET Norway asks: it can share its answers better. */
const round = (degrees: number) => Number(degrees.toFixed(4));

export const roundPlace = ({ latitude, longitude }: Place): Place => ({
	latitude: round(latitude),
	longitude: round(longitude),
});

/** No error tells the address asked for, which holds the coordinates. */
export function createMetNorway({
	url,
	userAgent,
	place,
	timeoutMs = 10_000,
}: MetNorwayOptions) {
	const { latitude, longitude } = roundPlace(place);

	return async function readPhase(
		date: string,
		signal: AbortSignal,
	): Promise<SunPhase> {
		const query = new URLSearchParams({
			lat: String(latitude),
			lon: String(longitude),
			date,
			// The day in Paris. In UTC, one day could have two solar midnights.
			offset: parisOffset(date),
		});
		const unreachable = (error: unknown) => {
			throw new Error(`MET Norway is unreachable${describe(error)}`);
		};
		const response = await fetch(`${url}?${query}`, {
			headers: { "User-Agent": userAgent, Accept: "application/json" },
			signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
		}).catch(unreachable);
		if (!response.ok) {
			await response.body?.cancel();
			const message = `MET Norway answered ${response.status}`;
			throw [403, 429].includes(response.status)
				? new RefusedError(message)
				: new Error(message);
		}
		// The network can also fail here, which says nothing about this day.
		const body = await response.text().catch(unreachable);
		const result = answer.safeParse(parseJson(body));
		if (!result.success) {
			throw new UnreadableError(
				`MET Norway sent an unexpected answer\n${z.prettifyError(result.error)}`,
			);
		}
		const { sunrise, sunset, solarnoon, solarmidnight } =
			result.data.properties;
		return {
			date,
			sunrise: sunrise?.time
				? { at: sunrise.time, azimuth: sunrise.azimuth }
				: null,
			sunset: sunset?.time
				? { at: sunset.time, azimuth: sunset.azimuth }
				: null,
			solarNoon: solarnoon?.time
				? { at: solarnoon.time, elevation: solarnoon.disc_centre_elevation }
				: null,
			solarMidnight: solarmidnight?.time
				? {
						at: solarmidnight.time,
						elevation: solarmidnight.disc_centre_elevation,
					}
				: null,
		};
	};
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/** The name of a time-out, or the code of a network failure. */
function describe(error: unknown): string {
	const { data } = z
		.union([
			z.object({ name: z.literal("TimeoutError") }),
			z.object({ cause: z.object({ code: z.string() }) }),
		])
		.safeParse(error);
	if (!data) return "";
	return ` (${"cause" in data ? data.cause.code : data.name})`;
}
