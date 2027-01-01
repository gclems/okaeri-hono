export type Timings = {
	/** From opening the socket to being authenticated. */
	connectTimeoutMs: number;
	answerTimeoutMs: number;
	/** From sending a command to giving up on its answer (C3). */
	commandTimeoutMs: number;
	/** How long a room script may wait for its turn before being dropped (C2). */
	scriptWaitMs: number;
	/** After this time, a script that never answered no longer holds the others. */
	scriptMaxMs: number;
	retryMinMs: number;
	retryMaxMs: number;
	/** Longer, because Home Assistant notifies of each refused token. */
	refusedTokenRetryMaxMs: number;
	pingIntervalMs: number;
	pingTimeoutMs: number;
	/** Registry changes come in bursts: one load serves them all. */
	coalesceMs: number;
};

export const defaultTimings: Timings = {
	connectTimeoutMs: 10_000,
	answerTimeoutMs: 30_000,
	commandTimeoutMs: 10_000,
	scriptWaitMs: 10_000,
	scriptMaxMs: 60_000,
	retryMinMs: 1_000,
	retryMaxMs: 30_000,
	refusedTokenRetryMaxMs: 300_000,
	pingIntervalMs: 30_000,
	pingTimeoutMs: 10_000,
	coalesceMs: 200,
};

/** Doubles after each failure, up to a maximum. */
export function waitBeforeRetry(
	failures: number,
	minMs: number,
	maxMs: number,
): number {
	return Math.min(maxMs, minMs * 2 ** (failures - 1));
}
