import type {
	Device,
	Room as DisplayedRoom,
	Weather,
	WeatherCondition,
} from "#shared/devices.ts";
import type { HomeChange, HomeSnapshot } from "#shared/live-messages.ts";
import {
	type DeviceDefinition,
	projectDevice,
	readJournaled,
} from "./devices/define-device.ts";
import { devices as knownDevices } from "./devices/index.ts";
import { findEntities } from "./find-entities.ts";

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

/** Where an entity stands in the home. Each part is null when it is not known. */
export type EntityPlace = {
	entityName: string | null;
	device: { id: string; name: string } | null;
	room: DisplayedRoom | null;
};

/** What `weather` tells about a device (C5). Its days are those of Paris. */
export type Forecasts = Pick<
	Weather,
	"minTemperature" | "maxTemperature" | "hourlyForecasts" | "dailyForecasts"
>;

/** An entity that can give forecasts. */
export type ForecastSource = {
	deviceId: string;
	entityId: string;
	temperatureUnit: string | null;
};

export type ForecastKind = "hourly" | "daily";

/** One forecast, as Home Assistant gives it. */
export type Forecast = {
	at: Date;
	condition: WeatherCondition | null;
	/** The highest one, for a day. */
	temperature: number | null;
	lowTemperature: number | null;
	humidity: number | null;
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

const isWeather = (entityId: string) => entityId.startsWith("weather.");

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
	/** The same for its journal: the device is still displayed. */
	onJournalError?: (deviceId: string, error: unknown) => void;
};

/**
 * The home as last described by Home Assistant, and what screens display of it.
 * Nothing else writes to it.
 */
export function createHomeState({
	definitions = knownDevices,
	onDeviceError = () => {},
	onJournalError = () => {},
}: HomeOptions = {}) {
	let isConnected = false;
	let rooms: Map<string, Room> | null = null;
	let devices: Map<string, HomeDevice> | null = null;
	let entities: Map<string, HomeEntity> | null = null;
	let entitiesByDevice = new Map<string, HomeEntity[]>();
	// Holds every state, even without a known entity: lists and states arrive in
	// any order, and a state received too early would otherwise be lost.
	let states = new Map<string, EntityState>();

	/** By device. They come from `weather`, and are not entities (C5). */
	const forecasts = new Map<string, Forecasts>();

	let displayedRooms: DisplayedRoom[] = [];
	const displayedDevices = new Map<string, Device>();
	/** How each displayed device was recognized: no other is journaled (T2). */
	const recognized = new Map<string, DeviceDefinition>();
	const failingDevices = new Set<string>();
	const failingJournals = new Set<string>();
	const listeners = new Set<(change: HomeChange) => void>();
	const journalListeners = new Set<(states: EntityState[]) => void>();

	function emit(change: HomeChange): void {
		for (const listener of listeners) listener(change);
	}

	const findAmong = (deviceId: string) =>
		findEntities(entitiesByDevice.get(deviceId) ?? [], (entityId) =>
			states.get(entityId),
		);

	/** Said once, until it works again (C6). */
	function report(
		failing: Set<string>,
		tell: (deviceId: string, error: unknown) => void,
		deviceId: string,
		error: unknown,
	): void {
		if (!failing.has(deviceId)) tell(deviceId, error);
		failing.add(deviceId);
	}

	function project(deviceId: string): Device | null {
		recognized.delete(deviceId);
		const device = devices?.get(deviceId);
		if (!device) return null;
		try {
			const find = findAmong(deviceId);
			for (const definition of definitions) {
				if (!definition.matches(device)) continue;
				const projection = projectDevice(
					definition,
					device,
					find,
					forecasts.get(deviceId),
				);
				if (projection) {
					recognized.set(deviceId, definition);
					failingDevices.delete(deviceId);
					return projection;
				}
			}
			failingDevices.delete(deviceId);
		} catch (error) {
			report(failingDevices, onDeviceError, deviceId, error);
		}
		return null;
	}

	/**
	 * Tells the journal where a device stands, changed or not. Nothing while the
	 * home is not fully loaded: a cut is not an event.
	 */
	function tellJournal(deviceId: string): void {
		const definition = recognized.get(deviceId);
		if (!isConnected || !definition || journalListeners.size === 0) return;
		try {
			const journaled = readJournaled(definition, findAmong(deviceId))
				// Gone, or never given: there is nothing to say about it.
				.filter(({ entityId }) => states.has(entityId));
			for (const listener of journalListeners) listener(journaled);
			failingJournals.delete(deviceId);
		} catch (error) {
			report(failingJournals, onJournalError, deviceId, error);
		}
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
		// Screens first (C7).
		tellJournal(deviceId);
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
			for (const deviceId of recognized.keys()) tellJournal(deviceId);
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
		/** Can come before the device itself. */
		setForecasts(deviceId: string, next: Forecasts): void {
			forecasts.set(deviceId, next);
			refreshDevice(deviceId);
		},
		/** The weather entities of displayed devices, which can give forecasts. */
		forecastSources: (): ForecastSource[] =>
			[...displayedDevices.values()].flatMap(({ id, type }) => {
				const entity =
					type === "weather" &&
					entitiesByDevice.get(id)?.find((item) => isWeather(item.id));
				if (!entity) return [];
				const unit = states.get(entity.id)?.attributes.temperature_unit;
				return {
					deviceId: id,
					entityId: entity.id,
					temperatureUnit: typeof unit === "string" ? unit : null,
				};
			}),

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
		 * Gives the state of journaled entities: all of them once connected, then
		 * those of a device each time it is heard of, changed or not. Always after
		 * the screens (C7). Returns a function that stops it.
		 */
		subscribeToJournal(listener: (states: EntityState[]) => void): () => void {
			journalListeners.add(listener);
			return () => journalListeners.delete(listener);
		},
		locate: (entityId: string): EntityPlace => {
			const entity = entities?.get(entityId);
			const device = devices?.get(entity?.deviceId ?? "");
			const room = rooms?.get(device?.areaId ?? "");
			return {
				entityName: entity?.name ?? null,
				device: device ? { id: device.id, name: device.name } : null,
				room: room ? { id: room.id, name: room.name } : null,
			};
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
