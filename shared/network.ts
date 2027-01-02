import { z } from "zod";

/** In bits per second. */
const rate = z.number().nonnegative();

/** What crosses the router, and its averages over the last minutes. */
export const networkRate = z.object({
	download: rate,
	upload: rate,
	averageDownload: rate,
	averageUpload: rate,
	/** How long the averages cover. */
	coveredMs: z.number().nonnegative(),
	/**
	 * How long ago it was measured when this was sent. Not a date: the clock of a
	 * screen can be wrong.
	 */
	ageMs: z.number().nonnegative(),
});

export const networkState = z.object({
	/** False when the server was not told where UniFi is. */
	isConfigured: z.boolean(),
	/** The last one known. Null until the first answer (C8). */
	rate: networkRate.nullable(),
});

export type NetworkRate = z.infer<typeof networkRate>;
export type NetworkState = z.infer<typeof networkState>;
