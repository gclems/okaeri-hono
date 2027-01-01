import type { Device } from "#shared/devices.ts";
import type { EntityState, Forecasts, HomeDevice } from "../home-state.ts";
import type { Reader } from "./readers.ts";

export type FoundEntity = {
	entityId: string;
	/** Null when unavailable, unknown, or not received yet (C8). */
	value: string | null;
	attributes: Record<string, unknown>;
};

/** Looks among the entities of one device. */
export type Find = {
	byDomain: (domain: string) => FoundEntity | null;
	/** By what follows the name of the device, as in `sensor.door_batterie`. */
	bySuffix: (domain: string, suffix: string) => FoundEntity | null;
	/** By its ending alone, for entities that are not all named after the device. */
	byEnding: (domain: string, ending: string) => FoundEntity | null;
};

type Entities = Record<string, Reader<unknown>>;

/** What each reader gives, under the same name. */
type Values<Read extends Entities> = {
	[Name in keyof Read]: ReturnType<Read[Name]["read"]>;
};

export type DeviceDefinition<Read extends Entities = Entities> = {
	matches: (device: HomeDevice) => boolean;
	/** What is read of the device. Each name stands for one entity. */
	entities: Read;
	/**
	 * What the screens see, or null when the device lacks the needed entity.
	 * Written as a method, so that a list can hold every type of device.
	 */
	project(
		device: HomeDevice,
		values: Values<Read>,
		/** Of a weather device (C5). Null until they are known. */
		forecasts?: Forecasts | null,
	): Device | null;
	/** What the journal follows, among the names above (C4). */
	journal: readonly NoInfer<keyof Read & string>[];
};

/** Everything Okaeri knows about one type of device (F5). */
export const defineDevice = <Read extends Entities>(
	definition: DeviceDefinition<Read>,
): DeviceDefinition<Read> => definition;

/** Reads the named entities of a device, then describes it. */
export function projectDevice(
	{ entities, project }: DeviceDefinition,
	device: HomeDevice,
	find: Find,
	forecasts: Forecasts | null = null,
): Device | null {
	const values = Object.entries(entities).map(([name, reader]) => [
		name,
		reader.read(reader.find(find)),
	]);
	return project(device, Object.fromEntries(values), forecasts);
}

/** State of the entities that the journal follows, as Home Assistant gives it. */
export function readJournaled(
	{ entities, journal }: DeviceDefinition,
	find: Find,
): EntityState[] {
	return journal.flatMap((name) => {
		const reader = entities[name];
		const entity = reader?.find(find);
		if (!entity) return [];
		const { entityId, value, attributes } = entity;
		return { entityId, value, attributes: reader?.keep?.(attributes) ?? {} };
	});
}
