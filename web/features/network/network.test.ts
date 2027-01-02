import { expect, it, vi } from "vitest";
import { formatNumber } from "../../ui/format.ts";
import {
	describePeriod,
	formatAge,
	missingRateMessage,
	rateAgeInSeconds,
	scheduleReturn,
	toByteRate,
} from "./network.ts";

const rate = {
	download: 0,
	upload: 0,
	averageDownload: 0,
	averageUpload: 0,
	coveredMs: 0,
	ageMs: 1_500,
};
const plain = (text: string) => text.replaceAll(/[\u00a0\u202f]/g, " ");

it.each([
	[0, "0,00 o/s"],
	[8, "1,00 o/s"],
	[8 * 1023, "1 023,00 o/s"],
	[8 * 1024, "1,00 Ko/s"],
	[8 * 1024 * 1.5, "1,50 Ko/s"],
	[8 * 1024 ** 2 * 2.345, "2,35 Mo/s"],
	[8 * 1024 ** 3, "1,00 Go/s"],
	[8 * 1024 ** 4, "1 024,00 Go/s"],
])("writes %s bits per second as %s", (bits, text) => {
	const { value, unit } = toByteRate(bits);
	expect(plain(`${formatNumber(value, 2)} ${unit}`)).toBe(text);
});

it("says why there is no rate, and never shows 0 instead (C8)", () => {
	const known = { isConfigured: true, rate: null, receivedAt: 0 };
	expect(missingRateMessage(null)).toBe("En attente des données…");
	expect(missingRateMessage(known)).toBe("Pas de données");
	expect(missingRateMessage({ ...known, isConfigured: false })).toMatch(
		/pas configuré/,
	);
	expect(missingRateMessage({ ...known, rate })).toBeNull();
});

it("counts the age from what the server said", () => {
	const network = { isConfigured: true, rate, receivedAt: 10_000 };
	expect(rateAgeInSeconds(network, 10_000)).toBe(1);
	expect(rateAgeInSeconds(network, 20_600)).toBe(12);
	expect(rateAgeInSeconds(network, 9_000)).toBe(1);
});

it("writes ages and periods", () => {
	expect(plain(formatAge(59))).toBe("59 s");
	expect(plain(formatAge(119))).toBe("1 min");
	expect(plain(formatAge(7_500))).toBe("2 h 05");
	expect(describePeriod(59_999)).toBe("Moyennes sur moins d’une minute");
	expect(plain(describePeriod(198_000))).toBe("Moyennes sur environ 3 min");
});

it("goes back to the rates after 2 minutes, unless it is cancelled", () => {
	vi.useFakeTimers();
	try {
		const goBack = vi.fn();
		scheduleReturn(goBack)();
		scheduleReturn(goBack);
		vi.advanceTimersByTime(119_999);
		expect(goBack).not.toHaveBeenCalled();
		vi.advanceTimersByTime(240_000);
		expect(goBack).toHaveBeenCalledOnce();
	} finally {
		vi.useRealTimers();
	}
});
