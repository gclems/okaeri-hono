import { expect, it } from "vitest";
import {
	createHomeState,
	type RegisteredEntity,
} from "../../../server/home/home-state.ts";

const entity = (
	id: string,
	overrides: Partial<RegisteredEntity> = {},
): RegisteredEntity => ({
	id,
	name: id,
	deviceId: "device",
	platform: "hue",
	isDisabled: false,
	...overrides,
});

const state = (entityId: string, value: string | null = "on") => ({
	entityId,
	value,
	attributes: {},
});

it("keeps the same entities as Laravel", () => {
	const home = createHomeState();
	home.setEntities([
		entity("light.kept"),
		entity("light.disabled", { isDisabled: true }),
		entity("sun.sun", { deviceId: null }),
		entity("light.blank", { name: " " }),
	]);
	expect(home.entities()).toEqual([
		{
			id: "light.kept",
			name: "light.kept",
			deviceId: "device",
			platform: "hue",
		},
	]);
});

it("gives states of kept entities only, whatever the order", () => {
	const home = createHomeState();
	home.setStates([state("light.a"), state("sun.sun")]);
	expect(home.state("light.a")).toBeNull();
	home.setEntities([entity("light.a"), entity("light.b")]);
	expect(home.state("light.a")).toEqual(state("light.a"));
	expect(home.state("light.b")).toBeNull();
	expect(home.state("sun.sun")).toBeNull();
	home.setEntities([entity("light.b")]);
	expect(home.state("light.a")).toBeNull();
});

it("replaces lists, so that removed items disappear", () => {
	const home = createHomeState();
	const room = {
		id: "salon",
		name: "Salon",
		temperatureEntityId: null,
		humidityEntityId: null,
	};
	home.setRooms([room, { ...room, id: "cave" }]);
	home.setRooms([room]);
	home.setStates([state("input_text.a"), state("input_text.b")]);
	home.setStates([state("input_text.b")]);
	expect(home.rooms()).toEqual([room]);
	expect(home.inputs()).toEqual([state("input_text.b")]);
	expect(home.counts()).toEqual({ rooms: 1, devices: null, entities: null });
});

it("keeps everything when disconnected", () => {
	const home = createHomeState();
	home.setConnected(true);
	home.setEntities([entity("light.a")]);
	home.setState(state("light.a"));
	home.setConnected(false);
	expect(home.isConnected()).toBe(false);
	expect(home.state("light.a")).toEqual(state("light.a"));
});
