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
};

export type DeviceDefinition = {
	matches: (device: HomeDevice) => boolean;
	/** What the screens see, or null when the device lacks the needed entity. */
	project: (device: HomeDevice, find: Find) => Device | null;
};

/** Everything Okaeri knows about one type of device (F5). */
export const defineDevice = (definition: DeviceDefinition): DeviceDefinition =>
	definition;
