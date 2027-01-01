import type { Car } from "#shared/devices.ts";
import { formatDuration, UNKNOWN } from "../../ui/format.ts";

export type ChargeLevel = "low" | "medium" | "good" | "high" | "unknown";

export function levelOf(battery: number | null): ChargeLevel {
	if (battery === null) return "unknown";
	if (battery <= 20) return "low";
	if (battery <= 50) return "medium";
	return battery < 70 ? "good" : "high";
}

/** What to say of the plug and the charge. Null for what is better left out. */
export function describeCharge({
	isPlugged,
	isCharging,
	remainingChargingMinutes: minutes,
}: Pick<Car, "isPlugged" | "isCharging" | "remainingChargingMinutes">): {
	plug: string;
	charge: string | null;
	remaining: string | null;
} {
	return {
		plug: choose(isPlugged, "Branchée", "Débranchée", "Branchement"),
		// An unplugged car has nothing to say of its charge.
		charge:
			isPlugged === false
				? null
				: choose(isCharging, "En charge", "Pas en charge", "Charge"),
		remaining:
			isCharging && isPlugged !== false
				? minutes === null
					? UNKNOWN
					: formatDuration(minutes)
				: null,
	};
}

function choose(
	value: boolean | null,
	yes: string,
	no: string,
	subject: string,
): string {
	if (value === null) return `${subject} : ${UNKNOWN}`;
	return value ? yes : no;
}
