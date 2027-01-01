import { addDays, parisDate, parisHour } from "#shared/paris-date.ts";

const offsetFormat = new Intl.DateTimeFormat("en-GB", {
	timeZone: "Europe/Paris",
	timeZoneName: "longOffset",
});

/**
 * As in "+01:00", at the beginning of a day in Paris. Clocks change at 1:00 UTC,
 * so midnight in Paris and midnight UTC always share the same offset.
 */
export function parisOffset(date: string): string {
	const parts = offsetFormat.formatToParts(new Date(`${date}T00:00:00Z`));
	const name = parts.find(({ type }) => type === "timeZoneName")?.value ?? "";
	return name.replace("GMT", "");
}

export const startOfParisDay = (date: string): Date =>
	new Date(`${date}T00:00:00${parisOffset(date)}`);

const CHECK_INTERVAL_MS = 10_000;

/**
 * Calls back each day when this hour begins in Paris, but not at once. Short
 * checks rather than one long wait, which a clock set late would mislead.
 * Returns how to stop.
 */
export function everyParisDay(
	{ hour, now }: { hour: number; now: () => Date },
	run: () => void,
): () => void {
	/** The last day on which this hour has come. */
	const lastDue = () => {
		const date = now();
		const today = parisDate(date);
		return parisHour(date) >= hour ? today : addDays(today, -1);
	};
	let done = lastDue();
	const timer = setInterval(() => {
		const due = lastDue();
		if (due === done) return;
		done = due;
		run();
	}, CHECK_INTERVAL_MS);
	return () => clearInterval(timer);
}
