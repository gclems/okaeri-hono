import type { Measurement } from "#shared/devices.ts";

const HOT = 26;
const COLD = 17;

/** Null when the temperature is fine, or not known. */
export function findDiscomfort(
	temperature: Measurement | null,
): "hot" | "cold" | null {
	if (!temperature) return null;
	if (temperature.value >= HOT) return "hot";
	return temperature.value <= COLD ? "cold" : null;
}
