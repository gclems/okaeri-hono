import type { Device, Room } from "#shared/devices.ts";
import type { HomeStore } from "./home-store.ts";

// Selectors that give a list: compare them shallowly, to render only on change.

export type Home = Pick<HomeStore, "rooms" | "devices">;
type Type = Device["type"];
type DeviceOf<Wanted extends Type> = Extract<Device, { type: Wanted }>;

export const byName = (a: { name: string }, b: { name: string }) =>
	a.name.localeCompare(b.name, "fr", { numeric: true });

export const selectDevices =
	<Wanted extends Type>(type: Wanted) =>
	({ devices }: Pick<Home, "devices">): DeviceOf<Wanted>[] =>
		[...devices.values()]
			.filter((device): device is DeviceOf<Wanted> => device.type === type)
			.toSorted(byName);

/** Rooms with at least one such device. */
export const selectRoomsWith = (type: Type) => (home: Home) => {
	const roomIds = new Set(
		selectDevices(type)(home).map(({ roomId }) => roomId),
	);
	return home.rooms.filter(({ id }: Room) => roomIds.has(id)).toSorted(byName);
};

export const selectDevicesIn =
	<Wanted extends Type>(type: Wanted, roomId: string) =>
	(home: Home) =>
		selectDevices(type)(home).filter((device) => device.roomId === roomId);
