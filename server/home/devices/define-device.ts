import type { Device } from "#shared/devices.ts";
import type { HomeDevice } from "../home-state.ts";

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
	/** From 0 to 100, or null when it is not known (C8). */
	battery: () => number | null;
};

export type DeviceDefinition = {
	matches: (device: HomeDevice) => boolean;
	/** What the screens see, or null when the device lacks the needed entity. */
	project: (device: HomeDevice, find: Find) => Device | null;
};

/** Everything Okaeri knows about one type of device (F5). */
export const defineDevice = (definition: DeviceDefinition): DeviceDefinition =>
	definition;
