// Always in Paris, whatever the clock of the device says (F14).
const timeZone = "Europe/Paris";

const time = new Intl.DateTimeFormat("fr-FR", {
	hour: "2-digit",
	minute: "2-digit",
	timeZone,
});
const fullDate = new Intl.DateTimeFormat("fr-FR", {
	weekday: "short",
	day: "2-digit",
	month: "short",
	year: "numeric",
	timeZone,
});

// A date alone is the same everywhere: read as UTC, it never moves.
const asDate = (date: string) => new Date(`${date}T00:00:00Z`);
const weekday = new Intl.DateTimeFormat("fr-FR", {
	weekday: "short",
	timeZone: "UTC",
});
const shortDate = new Intl.DateTimeFormat("fr-FR", {
	weekday: "short",
	day: "2-digit",
	month: "2-digit",
	timeZone: "UTC",
});

/** As in "08:05". */
export const formatTime = (instant: Date) => time.format(instant);

/** As in "ven. 01 janv. 2027". */
export const formatFullDate = (instant: Date) => fullDate.format(instant);

/** As in "ven.", for a day such as "2027-01-01". */
export const formatWeekday = (date: string) => weekday.format(asDate(date));

/** As in "ven. 01/01". */
export const formatShortDate = (date: string) => shortDate.format(asDate(date));
