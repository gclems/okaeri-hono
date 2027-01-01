import type { Measurement } from "#shared/devices.ts";
import type { Find, FoundEntity } from "./define-device.ts";

/** How to find one entity of a device, and what to keep of it. */
export type Reader<Value> = {
	find: (find: Find) => FoundEntity | null;
	/** Given null when the device has no such entity. */
	read: (entity: FoundEntity | null) => Value;
	/** The attributes that the journal keeps next to the state. None if absent. */
	keep?: Keep;
};

type Attributes = Record<string, unknown>;
type Keep = (attributes: Attributes) => Attributes;

/** Those of the list that the entity has. */
export const only =
	(...names: string[]): Keep =>
	(attributes) =>
		Object.fromEntries(
			names.flatMap((name) =>
				Object.hasOwn(attributes, name) ? [[name, attributes[name]]] : [],
			),
		);

const keepUnit = only("unit_of_measurement");

/** The entity itself, for a device known by its domain, such as `lock`. */
export const byDomain = (
	domain: string,
	keep?: Keep,
): Reader<FoundEntity | null> => ({
	find: (find) => find.byDomain(domain),
	read: (entity) => entity,
	keep,
});

/** The entity itself, when its attributes matter. */
export const byDomainAndSuffix = (
	domain: string,
	suffix: string,
	keep?: Keep,
): Reader<FoundEntity | null> => ({
	find: (find) => find.bySuffix(domain, suffix),
	read: (entity) => entity,
	keep,
});

/** The same entity, found by its ending alone. */
export const anyPrefix = <Value>({
	find,
	...rest
}: Reader<Value>): Reader<Value> => ({
	...rest,
	find: (among) => find({ ...among, bySuffix: among.byEnding }),
});

/** The same entity, whose state alone is kept in the journal. */
export const stateOnly = <Value>({
	find,
	read,
}: Reader<Value>): Reader<Value> => ({ find, read });

// Every reader below gives null for what is missing or not known (C8).

/** A number and its unit. */
export const sensor = (suffix: string): Reader<Measurement | null> => ({
	find: (find) => find.bySuffix("sensor", suffix),
	read: (entity) => {
		const value = toNumber(entity?.value);
		const unit = entity?.attributes.unit_of_measurement;
		return value === null
			? null
			: { value, unit: typeof unit === "string" ? unit : null };
	},
	keep: keepUnit,
});

const MINUTES_PER_UNIT = new Map([
	["s", 1 / 60],
	["min", 1],
	["h", 60],
]);

/** In minutes, whatever unit was chosen in Home Assistant. */
export const durationInMinutes = (suffix: string): Reader<number | null> => {
	const { find, read } = sensor(suffix);
	return {
		find,
		read: (entity) => {
			const duration = read(entity);
			return (
				duration &&
				duration.value * (MINUTES_PER_UNIT.get(duration.unit ?? "min") ?? 1)
			);
		},
	};
};

/** One of the texts a sensor can give. */
export const sensorState = (suffix: string): Reader<string | null> =>
	text("sensor", suffix);

/** The chosen option. */
export const select = (suffix: string): Reader<string | null> =>
	text("select", suffix);

/** "on" or "off". */
export const binarySensor = (suffix: string): Reader<string | null> =>
	text("binary_sensor", suffix);

/** From 0 to 100. */
export const percentage = (
	domain: string,
	suffix: string,
): Reader<number | null> => ({
	find: (find) => find.bySuffix(domain, suffix),
	read: (entity) => {
		const number = toNumber(entity?.value);
		return number !== null && number >= 0 && number <= 100 ? number : null;
	},
});

export const battery = (): Reader<number | null> =>
	percentage("sensor", "batterie");

const text = (domain: string, suffix: string): Reader<string | null> => ({
	find: (find) => find.bySuffix(domain, suffix),
	read: (entity) => entity?.value ?? null,
});

function toNumber(value: string | null | undefined): number | null {
	// An empty text would count as 0.
	const number = value?.trim() ? Number(value) : Number.NaN;
	return Number.isFinite(number) ? number : null;
}
