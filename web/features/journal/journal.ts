import type { JournalEvent } from "#shared/api.ts";
import { parisDate } from "#shared/paris-date.ts";
import { UNKNOWN } from "../../ui/format.ts";

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

// Always in Paris, whatever the clock of the device says (F14).
const hour = {
	hour: "2-digit",
	minute: "2-digit",
	timeZone: "Europe/Paris",
} as const;
const time = new Intl.DateTimeFormat("fr-FR", hour);
const dayAndTime = new Intl.DateTimeFormat("fr-FR", {
	weekday: "short",
	...hour,
});

/** As in "08:05", or "ven. 08:05" for another day than today. */
export function formatInstant(at: string, today: string): string {
	const instant = new Date(at);
	const format = parisDate(instant) === today ? time : dayAndTime;
	return format.format(instant);
}

/** As in `light`. */
export const domainOf = (entityId: string) => entityId.split(".", 1)[0] ?? "";

type Change = Pick<
	JournalEvent,
	"entityId" | "value" | "attributes" | "changes"
>;

/** What happened, in the words of the Laravel version. */
export function describeChange(event: Change): string {
	const { value, changes } = event;
	const hasNewValue = changes.includes("value");
	if (hasNewValue && value === null) return UNKNOWN;
	const description =
		domainOf(event.entityId) === "light"
			? describeLight(event, hasNewValue)
			: hasNewValue && describeValue(event);
	return description || changes.filter((name) => name !== "value").join(", ");
}

function describeLight(
	{ value, attributes: { brightness }, changes }: Change,
	hasNewValue: boolean,
): string | null {
	// Home Assistant counts from 0 to 255.
	const percentage =
		typeof brightness === "number"
			? `${Math.round((brightness / 255) * 100)}%`
			: null;
	if (hasNewValue) {
		if (value !== "on") return "éteinte";
		return percentage ? `allumée – ${percentage}` : "allumée";
	}
	if (changes.includes("brightness") && percentage) {
		return `luminosité ${percentage}`;
	}
	return changes.includes("rgb_color") ? "couleur modifiée" : null;
}

function describeValue({ value, attributes }: Change): string {
	const text = value ?? "";
	// An empty text would count as 0.
	const amount = text.trim() ? Number(text) : Number.NaN;
	const unit = attributes.unit_of_measurement;
	return `${Number.isFinite(amount) ? number.format(amount) : text}${typeof unit === "string" ? unit : ""}`;
}
