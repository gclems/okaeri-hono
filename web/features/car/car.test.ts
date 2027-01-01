import { expect, it } from "vitest";
import { describeCharge, levelOf } from "./car.ts";

it.each([
	[null, "unknown"],
	[0, "low"],
	[20, "low"],
	[21, "medium"],
	[50, "medium"],
	[51, "good"],
	[69, "good"],
	[70, "high"],
	[100, "high"],
])("takes a battery at %s for %s", (battery, level) => {
	expect(levelOf(battery)).toBe(level);
});

const describe = (
	isPlugged: boolean | null,
	isCharging: boolean | null,
	remainingChargingMinutes: number | null = null,
) => describeCharge({ isPlugged, isCharging, remainingChargingMinutes });

it("tells how long a charge will last", () => {
	expect(describe(true, true, 125)).toEqual({
		plug: "Branchée",
		charge: "En charge",
		remaining: "2\u00a0h\u00a005",
	});
	expect(describe(true, true, null).remaining).toBe("–");
});

it("leaves out what does not apply", () => {
	expect(describe(true, false, 125)).toEqual({
		plug: "Branchée",
		charge: "Pas en charge",
		remaining: null,
	});
	expect(describe(false, false, 0)).toEqual({
		plug: "Débranchée",
		charge: null,
		remaining: null,
	});
});

it("C8: does not say that an unknown car is unplugged", () => {
	expect(describe(null, null)).toEqual({
		plug: "Branchement : –",
		charge: "Charge : –",
		remaining: null,
	});
});
