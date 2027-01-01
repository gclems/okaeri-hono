import type { Find, FoundEntity } from "./define-device.ts";

/** How to find one entity of a device, and what to keep of it. */
export type Reader<Value> = {
	find: (find: Find) => FoundEntity | null;
	/** Given null when the device has no such entity. */
	read: (entity: FoundEntity | null) => Value;
};

/** The entity itself, for a device known by its domain, such as `lock`. */
export const byDomain = (domain: string): Reader<FoundEntity | null> => ({
	find: (find) => find.byDomain(domain),
	read: (entity) => entity,
});

/** The chosen option. */
export const select = (suffix: string): Reader<string | null> => ({
	find: (find) => find.bySuffix("select", suffix),
	read: (entity) => entity?.value ?? null,
});

/** From 0 to 100, or null when it is not known (C8). */
export const battery = (): Reader<number | null> => ({
	find: (find) => find.bySuffix("sensor", "batterie"),
	read: (entity) => toPercentage(entity?.value),
});

function toPercentage(value: string | null | undefined): number | null {
	// An empty text would count as 0.
	const number = value?.trim() ? Number(value) : Number.NaN;
	return number >= 0 && number <= 100 ? number : null;
}
