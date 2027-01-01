/** Doubles after each failure, up to a maximum. */
export function waitBeforeRetry(
	failures: number,
	minMs: number,
	maxMs: number,
): number {
	return Math.min(maxMs, minMs * 2 ** (failures - 1));
}
