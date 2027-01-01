import { expect, it } from "vitest";
import type { Device } from "#shared/devices.ts";
import { selectLowBatteries } from "./batteries.ts";

const button = (id: string, battery: number | null): Device => ({
	type: "switch",
	id,
	name: `Bouton ${id}`,
	roomId: null,
	battery,
});

const select = (...devices: Device[]) =>
	selectLowBatteries({
		devices: new Map(devices.map((device) => [device.id, device])),
	}).map(({ id }) => id);

it("lists batteries at 20 % or less, the lowest first", () => {
	expect(
		select(
			button("10", 20),
			button("2", 20),
			button("3", 21),
			button("4", 0),
			button("5", 100),
		),
	).toEqual(["4", "2", "10"]);
});

it("C8: a battery that is not known is no alert", () => {
	expect(select(button("1", null))).toEqual([]);
});

it("counts every kind of device that has a battery", () => {
	const common = { name: "x", roomId: null, battery: 1 };
	const climate = { temperature: null, humidity: null, pressure: null };
	const lock = {
		entityId: "lock.x",
		status: "locked",
		changedBy: null,
	} as const;
	const light = {
		...{ entityId: "light.x", isOn: null, brightness: null },
		...{ color: null, supportsColor: null },
	};
	expect(
		select(
			{ type: "climate_sensor", id: "climate", ...common, ...climate },
			{
				...{ type: "door_lock", id: "door", ...common },
				...{ lock, isRemotelyControllable: true },
			},
			{ type: "light_bulb", id: "bulb", name: "x", roomId: null, light },
		),
	).toEqual(["climate", "door"]);
});
