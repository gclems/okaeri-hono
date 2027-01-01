// Dates as they are read in Paris, wherever the code runs (F14).

const parisTime = new Intl.DateTimeFormat("en-GB", {
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	hourCycle: "h23",
	timeZone: "Europe/Paris",
});

const read = (instant: Date): Record<string, string> =>
	Object.fromEntries(
		parisTime.formatToParts(instant).map(({ type, value }) => [type, value]),
	);

/** As in "2027-01-31". */
export function parisDate(instant: Date): string {
	const { year, month, day } = read(instant);
	return `${year}-${month}-${day}`;
}

/** From 0 to 23. */
export const parisHour = (instant: Date): number => Number(read(instant).hour);

/** Counts on the calendar: days of 23 or 25 hours do not matter. */
export function addDays(date: string, days: number): string {
	const moved = new Date(`${date}T00:00:00Z`);
	moved.setUTCDate(moved.getUTCDate() + days);
	return moved.toISOString().slice(0, 10);
}
