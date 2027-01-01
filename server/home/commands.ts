import type { Device, LightBulb } from "#shared/devices.ts";
import { LOCKABLE_STATUSES } from "#shared/devices.ts";
import type { HomeSnapshot } from "#shared/live-messages.ts";

export type Power = "on" | "off";
export type Rgb = [red: number, green: number, blue: number];

export type RoomLightsCommand = {
	type: "room_lights";
	roomId: string;
	state: Power;
};

/**
 * All that Okaeri can ask of Home Assistant. Nothing here opens a door, and
 * nothing here may (F9).
 */
export type Command =
	| RoomLightsCommand
	| { type: "bulb_power"; entityId: string; state: Power }
	| {
			type: "bulb_color";
			entityId: string;
			color?: Rgb;
			brightnessPercent?: number;
	  }
	| { type: "lock_door"; entityId: string };

// Every function below answers null, or nothing to do, when the home does not
// accept the command. A screen only names a room or a device: the entity always
// comes from the home.

const isBulb = (device: Device): device is LightBulb =>
	device.type === "light_bulb";

/** A bulb that cannot be reached would ignore the command without a word. */
function findReachableBulb(
	{ devices }: HomeSnapshot,
	deviceId: string,
): LightBulb | null {
	const bulb = devices.filter(isBulb).find(({ id }) => id === deviceId);
	return bulb && bulb.light.isOn !== null ? bulb : null;
}

export function switchRoomLights(
	{ rooms, devices }: HomeSnapshot,
	roomId: string,
	state: Power,
): RoomLightsCommand | null {
	const hasBulbs = devices
		.filter(isBulb)
		.some((bulb) => bulb.roomId === roomId);
	return hasBulbs && rooms.some(({ id }) => id === roomId)
		? { type: "room_lights", roomId, state }
		: null;
}

/**
 * One command per room with bulbs. Rooms known to be lit come first: these
 * commands run one after the other, and the last ones may be given up.
 */
export function switchOffAllLights(home: HomeSnapshot): RoomLightsCommand[] {
	const isLit = (roomId: string) =>
		home.devices
			.filter(isBulb)
			.some((bulb) => bulb.roomId === roomId && bulb.light.isOn);
	return home.rooms
		.map(({ id }) => switchRoomLights(home, id, "off"))
		.filter((command) => command !== null)
		.toSorted((a, b) => Number(isLit(b.roomId)) - Number(isLit(a.roomId)));
}

export function switchBulb(
	home: HomeSnapshot,
	deviceId: string,
	state: Power,
): Command | null {
	const bulb = findReachableBulb(home, deviceId);
	return bulb && { type: "bulb_power", entityId: bulb.light.entityId, state };
}

export function changeBulbColor(
	home: HomeSnapshot,
	deviceId: string,
	change: { color?: Rgb; brightnessPercent?: number },
): Command | null {
	const bulb = findReachableBulb(home, deviceId);
	if (!bulb || (change.color && !bulb.light.supportsColor)) return null;
	return { type: "bulb_color", entityId: bulb.light.entityId, ...change };
}

export function lockDoor(home: HomeSnapshot, deviceId: string): Command | null {
	const door = home.devices.find(({ id }) => id === deviceId);
	return door?.type === "door_lock" &&
		door.isRemotelyControllable &&
		LOCKABLE_STATUSES.includes(door.lock.status)
		? { type: "lock_door", entityId: door.lock.entityId }
		: null;
}
