import type { Device, Room as DisplayedRoom } from "#shared/devices.ts";
import type { HomeChange, HomeSnapshot } from "#shared/live-messages.ts";
import type { DeviceDefinition, Find } from "./devices/define-device.ts";
import { devices as knownDevices } from "./devices/index.ts";

/** Every id below is the one Home Assistant uses. */
export type Room = {
	id: string;
	name: string;
	temperatureEntityId: string | null;
	humidityEntityId: string | null;
};

export type HomeDevice = {
	id: string;
	name: string;
	areaId: string | null;
	manufacturer: string | null;
	model: string | null;
	isDisabled: boolean;
	/** A service, such as a weather provider, rather than a physical device. */
	isVirtual: boolean;
};

export type HomeEntity = {
	id: string;
	name: string;
	deviceId: string;
	platform: string | null;
};

/** An entity as Home Assistant registers it, before Okaeri picks its own. */
export type RegisteredEntity = Omit<HomeEntity, "deviceId"> & {
	deviceId: string | null;
	isDisabled: boolean;
};

export type EntityState = {
	entityId: string;
	value: string | null;
	attributes: Record<string, unknown>;
};

/** A count is null until Home Assistant has given the matching list once. */
export type HomeCounts = {
	rooms: number | null;
	devices: number | null;
	entities: number | null;
};

export type HomeState = ReturnType<typeof createHomeState>;

export function isKeptEntity(
	entity: RegisteredEntity,
): entity is RegisteredEntity & { deviceId: string } {
	return (
		entity.deviceId !== null && !entity.isDisabled && entity.name.trim() !== ""
	);
}

const isInput = (entityId: string) => entityId.startsWith("input_");

const isUnavailable = (value: string | null | undefined) =>
	value === "unavailable" || value === "unknown";

/** Good enough for what is displayed: plain data, always built the same way. */
const isSame = (a: unknown, b: unknown) =>
	JSON.stringify(a) === JSON.stringify(b);

function byId<Item extends { id: string }>(items: Item[]): Map<string, Item> {
	return new Map(items.map((item) => [item.id, item]));
}

export type HomeOptions = {
	definitions?: DeviceDefinition[];
	/** Told once when a device starts to fail, not at every state (C6). */
	onDeviceError?: (deviceId: string, error: unknown) => void;
};

/**
 * The home as last described by Home Assistant, and what screens display of it.
 * Nothing else writes to it.
 */
export function createHomeState({
	definitions = knownDevices,
	onDeviceError = () => {},
}: HomeOptions = {}) {
	let isConnected = false;
	let rooms: Map<string, Room> | null = null;
	let devices: Map<string, HomeDevice> | null = null;
	let entities: Map<string, HomeEntity> | null = null;
	let entitiesByDevice = new Map<string, HomeEntity[]>();
	// Holds every state, even without a known entity: lists and states arrive in
	// any order, and a state received too early would otherwise be lost.
	let states = new Map<string, EntityState>();

	let displayedRooms: DisplayedRoom[] = [];
	const displayedDevices = new Map<string, Device>();
	const failingDevices = new Set<string>();
	const listeners = new Set<(change: HomeChange) => void>();

	function emit(change: HomeChange): void {
		for (const listener of listeners) listener(change);
	}

	const findIn = (deviceId: string): Find => ({
		byDomain: (domain) => {
			const entity = entitiesByDevice
				.get(deviceId)
				?.find(({ id }) => id.startsWith(`${domain}.`));
			if (!entity) return null;
			const state = states.get(entity.id);
			return {
				entityId: entity.id,
				value: isUnavailable(state?.value) ? null : (state?.value ?? null),
				attributes: state?.attributes ?? {},
			};
		},
	});

	function project(deviceId: string): Device | null {
		const device = devices?.get(deviceId);
		if (!device) return null;
		try {
			const find = findIn(deviceId);
			for (const definition of definitions) {
				if (!definition.matches(device)) continue;
				const projection = definition.project(device, find);
				if (projection) {
					failingDevices.delete(deviceId);
					return projection;
				}
			}
			failingDevices.delete(deviceId);
		} catch (error) {
			if (!failingDevices.has(deviceId)) onDeviceError(deviceId, error);
			failingDevices.add(deviceId);
		}
		return null;
	}

	/** Tells listeners only if what they display changes. */
	function refreshDevice(deviceId: string): void {
		const device = project(deviceId);
		if (!device) {
			if (displayedDevices.delete(deviceId)) {
				emit({ type: "device.removed", deviceId });
			}
		} else if (!isSame(device, displayedDevices.get(deviceId))) {
			displayedDevices.set(deviceId, device);
			emit({ type: "device.updated", device });
		}
	}

	function refreshDevices(): void {
		const ids = [...displayedDevices.keys(), ...(devices?.keys() ?? [])];
		for (const deviceId of new Set(ids)) refreshDevice(deviceId);
	}

	function refreshEntity(entityId: string): void {
		const entity = entities?.get(entityId);
		if (entity) refreshDevice(entity.deviceId);
	}

	return {
		setConnected(connected: boolean): void {
			if (connected === isConnected) return;
			isConnected = connected;
			emit({ type: "home-assistant.status", connected });
		},
		setRooms(list: Room[]): void {
			rooms = byId(list);
			const next = [...rooms.values()].map(({ id, name }) => ({ id, name }));
			if (isSame(next, displayedRooms)) return;
			displayedRooms = next;
			emit({ type: "rooms.updated", rooms: next });
		},
		setDevices(list: HomeDevice[]): void {
			devices = byId(list);
			refreshDevices();
		},
		/** Keeps active entities attached to a device, as the Laravel version does. */
		setEntities(list: RegisteredEntity[]): void {
			entities = byId(
				list.filter(isKeptEntity).map(({ id, name, deviceId, platform }) => ({
					id,
					name,
					deviceId,
					platform,
				})),
			);
			entitiesByDevice = Map.groupBy(
				entities.values(),
				({ deviceId }) => deviceId,
			);
			refreshDevices();
		},
		setStates(list: EntityState[]): void {
			states = new Map(list.map((state) => [state.entityId, state]));
			refreshDevices();
		},
		setState(state: EntityState): void {
			states.set(state.entityId, state);
			refreshEntity(state.entityId);
		},
		removeState(entityId: string): void {
			states.delete(entityId);
			refreshEntity(entityId);
		},

		/** What a screen displays. Later changes are told to `subscribe`. */
		snapshot: (): HomeSnapshot => ({
			connected: isConnected,
			rooms: displayedRooms,
			devices: [...displayedDevices.values()],
		}),
		/**
		 * Calls the listener at each change of what is displayed, at once and in
		 * order. Returns a function that stops it.
		 */
		subscribe(listener: (change: HomeChange) => void): () => void {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},

		/**
		 * Connected, with the whole home loaded. When false, everything else is the
		 * last known state.
		 */
		isConnected: () => isConnected,
		rooms: (): Room[] => [...(rooms?.values() ?? [])],
		devices: (): HomeDevice[] => [...(devices?.values() ?? [])],
		entities: (): HomeEntity[] => [...(entities?.values() ?? [])],
		/** State of a kept entity, or null. */
		state: (entityId: string): EntityState | null =>
			(entities?.has(entityId) && states.get(entityId)) || null,
		/** The `input_*` helpers. They never leave the server (T3). */
		inputs: (): EntityState[] =>
			[...states.values()].filter(({ entityId }) => isInput(entityId)),
		counts: (): HomeCounts => ({
			rooms: rooms?.size ?? null,
			devices: devices?.size ?? null,
			entities: entities?.size ?? null,
		}),
	};
}
