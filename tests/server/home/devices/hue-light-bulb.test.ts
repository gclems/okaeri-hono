import { expect, it } from "vitest";
import { lightBulb } from "#shared/devices.ts";
import type { HomeDevice } from "../../../../server/home/home-state.ts";
import { createHomeState } from "../../../../server/home/home-state.ts";
import { entity, hueDevice, stateOf } from "../create-home.ts";

function project(
	value: string | null,
	attributes = {},
	overrides: Partial<HomeDevice> = {},
	entityId = "light.a",
) {
	const home = createHomeState();
	home.setDevices([hueDevice("a", overrides)]);
	home.setEntities([entity("sensor.a", "a"), entity(entityId, "a")]);
	home.setStates([stateOf(entityId, value, attributes)]);
	const [bulb] = home.snapshot().devices;
	// What the screens receive must be what they accept.
	return bulb ? lightBulb.parse(bulb) : null;
}

it("F3: describes a bulb with the ids of Home Assistant", () => {
	expect(
		project("on", {
			brightness: 51,
			rgb_color: [255, 128, 0],
			supported_color_modes: ["color_temp", "xy"],
		}),
	).toEqual({
		type: "light_bulb",
		id: "a",
		name: "Lampe a",
		roomId: "salon",
		light: {
			entityId: "light.a",
			isOn: true,
			brightness: 0.2,
			color: "rgb(255, 128, 0)",
			supportsColor: true,
		},
	});
});

it.each(["Signify Netherlands B.V.", "Philips", "PHILIPS Lighting"])(
	"recognizes a bulb made by %s",
	(manufacturer) => {
		expect(project("on", {}, { manufacturer })).not.toBeNull();
	},
);

it.each([
	["of another brand", { manufacturer: "IKEA" }, "light.a"],
	["without a brand", { manufacturer: null }, "light.a"],
	["without a light", {}, "switch.a"],
])("ignores a device %s", (_, overrides, entityId) => {
	expect(project("on", {}, overrides, entityId)).toBeNull();
});

it.each([
	["color", { supported_color_modes: ["xy"] }, true],
	["white only", { supported_color_modes: ["color_temp"] }, false],
	["undescribed", {}, null],
])("tells whether a %s bulb accepts a color", (_, attributes, expected) => {
	expect(project("on", attributes)?.light.supportsColor).toBe(expected);
});

it.each([
	["no color", { brightness: 128 }, "rgb(254, 206, 66)"],
	["a null color", { brightness: 128, rgb_color: null }, "rgb(254, 206, 66)"],
	["half a color", { brightness: 1, rgb_color: [1, 2] }, "rgb(254, 206, 66)"],
	["no brightness either", {}, null],
])("picks a color when there is %s", (_, attributes, expected) => {
	expect(project("on", attributes)?.light.color).toBe(expected);
});

it("keeps the brightness between 0 and 1", () => {
	expect(project("on", { brightness: 300 })?.light.brightness).toBe(1);
	expect(project("on", { brightness: -1 })?.light.brightness).toBe(0);
});

it.each(["unavailable", "unknown", null])(
	"C8: a bulb whose state is %s is neither on nor off",
	(value) => {
		const attributes = { brightness: 255, rgb_color: [1, 2, 3] };
		expect(project(value, attributes)?.light).toMatchObject({
			isOn: null,
			brightness: null,
			color: null,
		});
	},
);

it("C8: a bulb that is off is known to be off", () => {
	expect(project("off", { brightness: null })?.light).toMatchObject({
		isOn: false,
		brightness: null,
		color: null,
	});
	expect(project("on")?.light).toMatchObject({ isOn: true, brightness: null });
});

it("C8: a bulb whose state is missing is still there", () => {
	const home = createHomeState();
	home.setDevices([hueDevice("a")]);
	home.setEntities([entity("light.a", "a")]);
	expect(home.snapshot().devices).toMatchObject([
		{ id: "a", light: { isOn: null } },
	]);
});

it.each(["Room", "Zone"])("does not count a Hue %s as a bulb", (model) => {
	const home = createHomeState();
	home.setDevices([hueDevice("group", { model }), hueDevice("a")]);
	home.setEntities([entity("light.group", "group"), entity("light.a", "a")]);
	// Without `is_hue_group`, which is absent from an unavailable group.
	home.setStates([
		stateOf("light.group", "unavailable"),
		stateOf("light.a", "on"),
	]);
	expect(home.snapshot().devices.map(({ id }) => id)).toEqual(["a"]);
});
