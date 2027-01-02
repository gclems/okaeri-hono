/** Shown for what is not known (C8). */
export const UNKNOWN = "–";

/** In French, always with the given number of decimals. */
export function formatNumber(value: number, decimals = 0): string {
	return new Intl.NumberFormat("fr-FR", {
		minimumFractionDigits: decimals,
		maximumFractionDigits: decimals,
		// Never "-0".
		signDisplay: "negative",
	}).format(value);
}

/** As in "45 min", "2 h 05". */
export function formatDuration(minutes: number): string {
	const total = Math.max(0, Math.round(minutes));
	const hours = Math.floor(total / 60);
	const rest = total % 60;
	return hours === 0
		? `${rest}\u00a0min`
		: `${hours}\u00a0h\u00a0${String(rest).padStart(2, "0")}`;
}
