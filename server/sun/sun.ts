import { setTimeout as sleep } from "node:timers/promises";
import type { SunChange } from "#shared/live-messages.ts";
import { addDays, parisDate } from "#shared/paris-date.ts";
import type { SunPhase } from "#shared/sun.ts";
import type { Log } from "../lib/log.ts";
import { everyParisDay } from "../lib/paris-clock.ts";
import { waitBeforeRetry } from "../lib/retry.ts";
import { RefusedError, UnreadableError } from "./met-norway.ts";
import type { SunStore } from "./sun-store.ts";

const DAYS_AROUND = 7;
const CHECK_HOUR = 4;
const HOUR_MS = 3_600_000;

export const defaultTimings = {
	retryMinMs: 60_000,
	/** After a refusal, which insisting would only make longer. */
	refusedRetryMinMs: HOUR_MS,
	retryMaxMs: 12 * HOUR_MS,
};

export type SunOptions = {
	readPhase: (date: string, signal: AbortSignal) => Promise<SunPhase>;
	store: SunStore;
	log: Log;
	now?: () => Date;
	timings?: typeof defaultTimings;
};

export type Sun = {
	/** Known phases around today, in order. */
	phases: () => SunPhase[];
	/** Returns a function that stops the listener. */
	subscribe: (listener: (change: SunChange) => void) => () => void;
	stop: () => void;
};

/**
 * Keeps the phases of the sun around today: 7 days before, and 7 after. Asks
 * only for the missing ones, one at a time.
 */
export function startSun({
	readPhase,
	store,
	log,
	now = () => new Date(),
	timings = defaultTimings,
}: SunOptions): Sun {
	const stopping = new AbortController();
	const listeners = new Set<(change: SunChange) => void>();
	let known = new Map<string, SunPhase>();

	/** The database only serves the next start: without it, all goes on. */
	function attempt(action: () => void): void {
		try {
			action();
		} catch (error) {
			log.error("Sun phases not stored", error);
		}
	}

	const phases = () =>
		[...known.values()].toSorted((a, b) => (a.date < b.date ? -1 : 1));

	const publish = () => {
		for (const listener of listeners) {
			listener({ type: "sun.updated", phases: phases() });
		}
	};

	/** Resolves with what prevented it from knowing every day, if anything did. */
	async function update(): Promise<Error | null> {
		const today = parisDate(now());
		const dates = Array.from({ length: 2 * DAYS_AROUND + 1 }, (_, index) =>
			addDays(today, index - DAYS_AROUND),
		);
		const before = known.size;
		known = new Map([...known].filter(([date]) => dates.includes(date)));
		attempt(() => store.keepOnly(dates));

		let hasChanged = known.size !== before;
		let failure: Error | null = null;
		for (const date of dates) {
			if (known.has(date)) continue;
			try {
				const phase = await readPhase(date, stopping.signal);
				known.set(date, phase);
				hasChanged = true;
				attempt(() => store.save(phase));
			} catch (error) {
				failure = error instanceof Error ? error : new Error(String(error));
				// Only then can the next day have a better chance.
				if (!(failure instanceof UnreadableError)) break;
			}
			if (stopping.signal.aborted) return null;
		}
		if (hasChanged) publish();
		return failure;
	}

	let isDue = false;
	/** MET Norway asked to wait: nothing shortens that. */
	let isRefused = false;
	let waiting = new AbortController();

	async function run(): Promise<void> {
		let failures = 0;
		let lastFailure: Error | null = null;
		while (!stopping.signal.aborted) {
			isDue = false;
			const failure = await update();
			if (stopping.signal.aborted) return;
			if (failure && failure.message !== lastFailure?.message) {
				// Said once, not at every attempt.
				log.error("Sun phases not loaded, retrying", failure.message);
			}
			isRefused = failure instanceof RefusedError;
			if (!failure || isRefused !== lastFailure instanceof RefusedError) {
				failures = 0;
			}
			lastFailure = failure;
			if (failure) failures += 1;
			if (isDue && !isRefused) continue;

			waiting = new AbortController();
			const signal = AbortSignal.any([stopping.signal, waiting.signal]);
			if (failure) {
				const min = isRefused ? timings.refusedRetryMinMs : timings.retryMinMs;
				await sleep(
					waitBeforeRetry(failures, min, timings.retryMaxMs),
					undefined,
					{ signal },
				).catch(() => {});
			} else {
				await new Promise((resolve) =>
					signal.addEventListener("abort", resolve),
				);
			}
		}
	}

	attempt(() => {
		known = new Map(store.read().map((phase) => [phase.date, phase]));
	});
	const stopDays = everyParisDay({ hour: CHECK_HOUR, now }, () => {
		isDue = true;
		if (!isRefused) waiting.abort();
	});
	void run();

	return {
		phases,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		stop: () => {
			stopping.abort();
			stopDays();
		},
	};
}
