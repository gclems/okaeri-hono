import { setTimeout as sleep } from "node:timers/promises";
import type { NetworkChange } from "#shared/live-messages.ts";
import type { NetworkState } from "#shared/network.ts";
import type { Log } from "../lib/log.ts";
import { waitBeforeRetry } from "../lib/retry.ts";
import { createRateHistory } from "./rate-history.ts";
import type { UplinkRate } from "./unifi-client.ts";

export const defaultTimings = {
	pollMs: 2_000,
	retryMinMs: 2_000,
	retryMaxMs: 60_000,
};

export type NetworkOptions = {
	/** Null when UniFi is not configured: nothing is then asked. */
	readRate: ((signal: AbortSignal) => Promise<UplinkRate>) | null;
	log: Log;
	/** Milliseconds that no change of clock affects. */
	elapsed?: () => number;
	timings?: typeof defaultTimings;
};

export type Network = {
	state: () => NetworkState;
	/** Returns a function that stops the listener. */
	subscribe: (listener: (change: NetworkChange) => void) => () => void;
	stop: () => void;
};

/** Follows the rates of the router. A failure leaves the last ones, which age. */
export function startNetwork({
	readRate,
	log,
	elapsed = () => performance.now(),
	timings = defaultTimings,
}: NetworkOptions): Network {
	const stopping = new AbortController();
	const { signal } = stopping;
	const listeners = new Set<(change: NetworkChange) => void>();
	const history = createRateHistory();

	const state = (): NetworkState => ({
		isConfigured: readRate !== null,
		rate: history.summarize(elapsed()),
	});

	async function follow(read: NonNullable<typeof readRate>): Promise<void> {
		const reported = new Set<string>();
		let failures = 0;
		while (!signal.aborted) {
			const rate = await read(signal).catch((error: unknown) => {
				if (signal.aborted) return null;
				failures += 1;
				// Each one is said once, until all works again.
				const reason = error instanceof Error ? error.message : "Unknown error";
				if (!reported.has(reason)) {
					log.error("Network rate not read, retrying", reason);
				}
				reported.add(reason);
				return null;
			});
			if (signal.aborted) return;
			if (rate) {
				if (failures > 0) log.info("Network rate read again");
				failures = 0;
				reported.clear();
				history.add({ ...rate, tick: elapsed() });
				const change: NetworkChange = {
					type: "network.updated",
					network: state(),
				};
				for (const listener of listeners) listener(change);
			}
			const wait =
				failures === 0
					? timings.pollMs
					: waitBeforeRetry(failures, timings.retryMinMs, timings.retryMaxMs);
			await sleep(wait, undefined, { signal }).catch(() => {});
		}
	}

	if (readRate) void follow(readRate);

	return {
		state,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		stop: () => stopping.abort(),
	};
}
