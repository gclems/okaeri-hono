import type { NetworkRate } from "#shared/network.ts";
import type { UplinkRate } from "./unifi-client.ts";

const MAX_SAMPLES = 100;
/** Covers a few failures, but not an interruption that somebody would notice. */
const MAX_GAP_MS = 30_000;

/** `tick` is in milliseconds that no change of clock affects. */
type Sample = UplinkRate & { tick: number };

/**
 * The last samples, in memory. After a longer gap, they start again from
 * nothing: averages always cover one period without a hole, which ends with the
 * last measure.
 */
export function createRateHistory() {
	let samples: Sample[] = [];

	const average = (read: (sample: Sample) => number) =>
		Math.round(
			samples.reduce((sum, sample) => sum + read(sample), 0) / samples.length,
		);

	return {
		add(sample: Sample): void {
			const last = samples.at(-1);
			if (last && sample.tick - last.tick > MAX_GAP_MS) samples = [];
			samples = [...samples, sample].slice(-MAX_SAMPLES);
		},
		/** Null before the first sample (C8). */
		summarize(tick: number): NetworkRate | null {
			const [first, last] = [samples[0], samples.at(-1)];
			if (!first || !last) return null;
			return {
				download: last.download,
				upload: last.upload,
				averageDownload: average(({ download }) => download),
				averageUpload: average(({ upload }) => upload),
				coveredMs: Math.round(last.tick - first.tick),
				ageMs: Math.round(tick - last.tick),
			};
		},
	};
}
