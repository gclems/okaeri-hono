import { expect, it, vi } from "vitest";
import { device as sharedDevice } from "#shared/devices.ts";
import { projectDevice } from "../../../server/home/devices/define-device.ts";
import { devices as definitions } from "../../../server/home/devices/index.ts";
import { findEntities } from "../../../server/home/find-entities.ts";
import { createHomeState } from "../../../server/home/home-state.ts";
import { anonymise } from "../../../server/home-assistant/anonymise.ts";
import { lists, parseList } from "../../../server/home-assistant/messages.ts";
import { createSampleHome } from "./sample-home.ts";

const TYPES = {
	bulb: "light_bulb",
	dimmer: "switch",
	button: "switch",
	climate: "climate_sensor",
	meter: "electricity_meter",
	car: "car",
	weather: "weather",
	door: "door_lock",
};

function display(
	{ rooms, devices, entities, states } = createSampleHome(),
	onDeviceError = vi.fn(),
) {
	const home = createHomeState({ onDeviceError });
	home.setRooms(rooms);
	home.setDevices(devices);
	home.setEntities(entities);
	home.setStates(states);
	return home.snapshot().devices;
}

it("recognizes every kind of device", () => {
	const types = display().map(({ id, type }) => [id, type]);
	expect(Object.fromEntries(types)).toEqual(TYPES);
});

it("F5: exactly one definition can display each device", () => {
	const { devices, entities, states } = createSampleHome();
	for (const device of devices) {
		const find = findEntities(
			entities.flatMap(({ deviceId, ...rest }) =>
				deviceId === device.id ? [{ ...rest, deviceId }] : [],
			),
			(id) => states.find(({ entityId }) => entityId === id),
		);
		const able = definitions.filter(
			(definition) =>
				definition.matches(device) && projectDevice(definition, device, find),
		);
		expect(able, device.id).toHaveLength(1);
	}
});

it("C6: a device without entities leaves the others as they are", () => {
	const home = createSampleHome();
	const before = display(home);
	for (const { id } of home.devices) {
		const onDeviceError = vi.fn();
		const entities = home.entities.filter(({ deviceId }) => deviceId !== id);
		const after = display({ ...home, entities }, onDeviceError);
		const others = (list: typeof before) => list.filter((d) => d.id !== id);
		expect(others(after)).toEqual(others(before));
		expect(onDeviceError).not.toHaveBeenCalled();
	}
});

it("keeps every kind of device in an anonymised capture", () => {
	const capture = anonymise(createSampleHome());
	const devices = display({
		rooms: parseList(lists.rooms.item, capture.rooms).items,
		devices: parseList(lists.devices.item, capture.devices).items,
		entities: parseList(lists.entities.item, capture.entities).items,
		states: parseList(lists.states.item, capture.states).items,
	});
	expect(devices.map(({ type }) => type)).toEqual(
		display().map(({ type }) => type),
	);
	// Names and places aside, a capture shows the same home.
	const values = (list: typeof devices) =>
		list.map((item) => ({
			...sharedDevice.parse(item),
			...{ id: "", name: "", roomId: null, light: null, lock: null },
		}));
	expect(values(devices)).toEqual(values(display()));
});
