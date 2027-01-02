import type { Measurement } from "#shared/devices.ts";
import type { HomeStore } from "../../live/home-store.ts";
import { formatDuration } from "../../ui/format.ts";

const UNITS = ["o/s", "Ko/s", "Mo/s", "Go/s"];

/** In bytes, with the largest unit that leaves at least 1. */
export function toByteRate(bitsPerSecond: number): Measurement {
	let value = bitsPerSecond / 8;
	let index = 0;
	while (value >= 1024 && index < UNITS.length - 1) {
		value /= 1024;
		index += 1;
	}
	return { value, unit: UNITS[index] ?? null };
}

/** The code opens the Wi-Fi: it does not stay on a screen that is left alone. */
export const RETURN_MS = 120_000;

/** Goes back to the rates later. Returns how to cancel it. */
export function scheduleReturn(goBack: () => void): () => void {
	const timer = setTimeout(goBack, RETURN_MS);
	return () => clearTimeout(timer);
}

/** Null when there is a rate to show. */
export function missingRateMessage(
	network: HomeStore["network"],
): string | null {
	if (!network) return "En attente des données…";
	if (network.rate) return null;
	return network.isConfigured
		? "Pas de données"
		: "UniFi n’est pas configuré sur le serveur.";
}

/**
 * Age of the last measure, from what the server said and the time spent here
 * since. The clock of the screen plays no part.
 */
export function rateAgeInSeconds(
	network: HomeStore["network"],
	now: number,
): number {
	if (!network?.rate) return 0;
	const ageMs = network.rate.ageMs + Math.max(0, now - network.receivedAt);
	return Math.floor(ageMs / 1_000);
}

/** As in "12 s", then "3 min" or "2 h 05". */
export const formatAge = (seconds: number): string =>
	seconds < 60 ? `${seconds}\u00a0s` : formatDuration(Math.floor(seconds / 60));

export function describePeriod(coveredMs: number): string {
	const minutes = Math.floor(coveredMs / 60_000);
	return minutes === 0
		? "Moyennes sur moins d’une minute"
		: `Moyennes sur environ ${formatDuration(minutes)}`;
}
