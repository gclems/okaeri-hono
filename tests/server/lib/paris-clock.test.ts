import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, parisDate, parisHour } from "#shared/paris-date.ts";
import {
	everyParisDay,
	parisOffset,
	startOfParisDay,
} from "../../../server/lib/paris-clock.ts";

afterEach(() => void vi.useRealTimers());

describe("F14: days are those of Paris", () => {
	it.each([
		["2027-01-14T22:59:59Z", "2027-01-14", 23],
		["2027-01-14T23:00:00Z", "2027-01-15", 0],
		["2027-07-14T21:59:59Z", "2027-07-14", 23],
		["2027-07-14T22:00:00Z", "2027-07-15", 0],
		// Clocks go forward, then back.
		["2027-03-28T00:59:59Z", "2027-03-28", 1],
		["2027-03-28T01:00:00Z", "2027-03-28", 3],
		["2027-10-31T00:59:59Z", "2027-10-31", 2],
		["2027-10-31T01:00:00Z", "2027-10-31", 2],
		["2027-12-31T23:00:00Z", "2028-01-01", 0],
	])("%s is on %s at %i", (instant, date, hour) => {
		expect(parisDate(new Date(instant))).toBe(date);
		expect(parisHour(new Date(instant))).toBe(hour);
	});

	it.each([
		["2027-01-15", "+01:00", 24],
		["2027-07-15", "+02:00", 24],
		["2027-03-28", "+01:00", 23],
		["2027-10-31", "+02:00", 25],
	])("%s begins at %s and lasts %i hours", (date, offset, hours) => {
		expect(parisOffset(date)).toBe(offset);
		const start = startOfParisDay(date);
		const end = startOfParisDay(addDays(date, 1));
		expect(parisDate(start)).toBe(date);
		expect(parisHour(start)).toBe(0);
		expect((end.getTime() - start.getTime()) / 3_600_000).toBe(hours);
	});

	it("counts on the calendar", () => {
		expect(addDays("2027-12-31", 1)).toBe("2028-01-01");
		expect(addDays("2027-03-28", -28)).toBe("2027-02-28");
		expect(addDays("2027-10-31", 1)).toBe("2027-11-01");
	});
});

it.each([
	// One day of 23 hours, then one of 25.
	["2027-03-27T12:00:00Z", 0, ["2027-03-27T23:00", "2027-03-28T22:00"]],
	["2027-10-30T12:00:00Z", 0, ["2027-10-30T22:00", "2027-10-31T23:00"]],
	["2027-03-27T12:00:00Z", 4, ["2027-03-28T02:00", "2027-03-29T02:00"]],
	["2027-10-30T12:00:00Z", 4, ["2027-10-31T03:00", "2027-11-01T03:00"]],
])("calls back each day, from %s at %i:00", (start, hour, expected) => {
	vi.useFakeTimers({ now: new Date(start) });
	const calls: string[] = [];
	const stop = everyParisDay({ hour, now: () => new Date() }, () =>
		calls.push(new Date().toISOString().slice(0, 16)),
	);
	vi.advanceTimersByTime(48 * 3_600_000);
	expect(calls).toEqual(expected);
	stop();
	vi.advanceTimersByTime(48 * 3_600_000);
	expect(calls).toEqual(expected);
});
