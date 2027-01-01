import { expect, it } from "vitest";
import type { Device } from "#shared/devices.ts";
import {
	selectDevices,
	selectDevicesIn,
	selectRoomsWith,
} from "./select-devices.ts";

const button = (id: string, roomId: string | null): Device => ({
	type: "switch",
	id,
	name: `Bouton ${id}`,
	roomId,
	battery: null,
});
const climate: Device = {
	type: "climate_sensor",
	id: "climate",
	name: "Climat",
	roomId: "cave",
	temperature: null,
	humidity: null,
	pressure: null,
	battery: null,
};

const home = {
	rooms: [
		{ id: "salon", name: "Salon" },
		{ id: "cave", name: "Cave" },
		{ id: "etage", name: "Étage" },
	],
	devices: new Map(
		[
			button("10", "salon"),
			climate,
			button("2", "etage"),
			button("3", null),
		].map((device) => [device.id, device]),
	),
};

it("selects one type of device, by name, and its rooms", () => {
	const ids = (devices: Device[]) => devices.map(({ id }) => id);
	expect(ids(selectDevices("switch")(home))).toEqual(["2", "3", "10"]);
	expect(ids(selectDevicesIn("switch", "salon")(home))).toEqual(["10"]);
	expect(ids(selectDevicesIn("switch", "cave")(home))).toEqual([]);
	const rooms = selectRoomsWith("switch")(home);
	expect(rooms.map(({ name }) => name)).toEqual(["Étage", "Salon"]);
});
