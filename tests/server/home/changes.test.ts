import { expect, it, vi } from "vitest";
import type { HomeChange } from "#shared/live-messages.ts";
import { defineDevice } from "../../../server/home/devices/define-device.ts";
import { hueLightBulb } from "../../../server/home/devices/hue-light-bulb.ts";
import {
	createHomeState,
	type HomeOptions,
} from "../../../server/home/home-state.ts";
import { createHome, entity, hueDevice, stateOf } from "./create-home.ts";

function follow(options?: HomeOptions) {
	const home = createHome(options);
	const changes: HomeChange[] = [];
	const stop = home.subscribe((change) => changes.push(change));
	return { home, changes, stop };
}

it("tells only about the bulb that changes", () => {
	const { home, changes } = follow();
	home.setState(stateOf("light.b", "on", { brightness: 255 }));
	expect(changes).toMatchObject([
		{ type: "device.updated", device: { id: "b", light: { isOn: true } } },
	]);
	expect(home.snapshot().devices).toMatchObject([
		{ id: "a", light: { isOn: true } },
		{ id: "b", light: { isOn: true } },
	]);
});

it("stays silent when nothing displayed changes", () => {
	const { home, changes } = follow();
	home.setState(stateOf("light.a", "on", { brightness: 255, linkquality: 9 }));
	home.setState(stateOf("sensor.unknown", "12"));
	home.setDevices([hueDevice("a"), hueDevice("b", { model: "LWA001" })]);
	home.setEntities([entity("light.b", "b"), entity("light.a", "a")]);
	home.setRooms([
		{
			id: "salon",
			name: "Salon",
			temperatureEntityId: "sensor.t",
			humidityEntityId: null,
		},
	]);
	home.setConnected(true);
	expect(changes).toEqual([]);
});

it("follows a device that is renamed, moved, emptied or removed", () => {
	const { home, changes } = follow();
	home.setDevices([hueDevice("a", { name: "Lampadaire" }), hueDevice("b")]);
	home.setDevices([
		hueDevice("a", { name: "Lampadaire", areaId: "bureau" }),
		hueDevice("b"),
	]);
	home.setEntities([entity("light.b", "b")]);
	home.setDevices([]);
	expect(changes).toMatchObject([
		{ type: "device.updated", device: { id: "a", name: "Lampadaire" } },
		{ type: "device.updated", device: { id: "a", roomId: "bureau" } },
		{ type: "device.removed", deviceId: "a" },
		{ type: "device.removed", deviceId: "b" },
	]);
});

it("C8: a state that disappears becomes unknown, not off", () => {
	const { home, changes } = follow();
	home.removeState("light.b");
	expect(changes).toMatchObject([
		{ type: "device.updated", device: { id: "b", light: { isOn: null } } },
	]);
});

it("tells about rooms and the connection", () => {
	const { home, changes, stop } = follow();
	const room = { temperatureEntityId: null, humidityEntityId: null };
	home.setRooms([{ ...room, id: "salon", name: "Séjour" }]);
	home.setConnected(false);
	stop();
	home.setConnected(true);
	expect(changes).toEqual([
		{ type: "rooms.updated", rooms: [{ id: "salon", name: "Séjour" }] },
		{ type: "home-assistant.status", connected: false },
	]);
});

it("T3: input helpers never leave the server", () => {
	const { home, changes } = follow();
	home.setEntities([
		entity("light.a", "a"),
		entity("light.b", "b"),
		entity("input_boolean.vacances", "a"),
	]);
	home.setState(stateOf("input_boolean.vacances", "on"));
	home.setState(stateOf("input_text.note", "secret"));
	expect(home.inputs()).toHaveLength(2);
	expect(changes).toEqual([]);
	expect(Object.keys(home.snapshot()).toSorted()).toEqual([
		"connected",
		"devices",
		"rooms",
	]);
	expect(JSON.stringify(home.snapshot())).not.toMatch(/input_|secret/);
});

it("C6: a device that fails is reported once and left out", () => {
	const onDeviceError = vi.fn();
	const fragile = defineDevice({
		...hueLightBulb,
		project: (device, find) => {
			if (find.byDomain("light")?.attributes.broken) throw new Error("broken");
			return hueLightBulb.project(device, find);
		},
	});
	const { home, changes } = follow({ definitions: [fragile], onDeviceError });
	const broken = { broken: true };
	home.setState(stateOf("light.a", "on", broken));
	home.setState(stateOf("light.a", "off", broken));
	home.setState(stateOf("light.b", "on"));
	expect(onDeviceError).toHaveBeenCalledExactlyOnceWith(
		"a",
		new Error("broken"),
	);
	expect(changes).toMatchObject([
		{ type: "device.removed", deviceId: "a" },
		{ type: "device.updated", device: { id: "b" } },
	]);

	home.setState(stateOf("light.a", "on"));
	expect(home.snapshot().devices).toHaveLength(2);
	home.setState(stateOf("light.a", "on", broken));
	expect(onDeviceError).toHaveBeenCalledTimes(2);
});

it("has nothing to display before Home Assistant answers", () => {
	expect(createHomeState().snapshot()).toEqual({
		connected: false,
		rooms: [],
		devices: [],
	});
});
