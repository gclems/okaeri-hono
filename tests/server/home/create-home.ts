import type {
	EntityState,
	HomeDevice,
	HomeOptions,
	RegisteredEntity,
} from "../../../server/home/home-state.ts";
import { createHomeState } from "../../../server/home/home-state.ts";

export const hueDevice = (
	id: string,
	overrides: Partial<HomeDevice> = {},
): HomeDevice => ({
	id,
	name: `Lampe ${id}`,
	areaId: "salon",
	manufacturer: "Signify Netherlands B.V.",
	model: "LCA001",
	isDisabled: false,
	isVirtual: false,
	...overrides,
});

export const entity = (id: string, deviceId: string): RegisteredEntity => ({
	id,
	name: id,
	deviceId,
	platform: "hue",
	isDisabled: false,
});

export const stateOf = (
	entityId: string,
	value: string | null,
	attributes = {},
): EntityState => ({ entityId, value, attributes });

/** Two bulbs, "a" which is on and "b" which is off, in one room. */
export function createHome(options?: HomeOptions) {
	const home = createHomeState(options);
	home.setRooms([
		{
			id: "salon",
			name: "Salon",
			temperatureEntityId: null,
			humidityEntityId: null,
		},
	]);
	home.setDevices([hueDevice("a"), hueDevice("b")]);
	home.setEntities([entity("light.a", "a"), entity("light.b", "b")]);
	home.setStates([
		stateOf("light.a", "on", { brightness: 255 }),
		stateOf("light.b", "off"),
	]);
	home.setConnected(true);
	return home;
}
