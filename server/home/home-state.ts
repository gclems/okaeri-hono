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

function byId<Item extends { id: string }>(items: Item[]): Map<string, Item> {
	return new Map(items.map((item) => [item.id, item]));
}

/** The home as last described by Home Assistant. Nothing else writes to it. */
export function createHomeState() {
	let isConnected = false;
	let rooms: Map<string, Room> | null = null;
	let devices: Map<string, HomeDevice> | null = null;
	let entities: Map<string, HomeEntity> | null = null;
	// Holds every state, even without a known entity: lists and states arrive in
	// any order, and a state received too early would otherwise be lost.
	let states = new Map<string, EntityState>();

	return {
		setConnected(connected: boolean): void {
			isConnected = connected;
		},
		setRooms(list: Room[]): void {
			rooms = byId(list);
		},
		setDevices(list: HomeDevice[]): void {
			devices = byId(list);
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
		},
		setStates(list: EntityState[]): void {
			states = new Map(list.map((state) => [state.entityId, state]));
		},
		setState(state: EntityState): void {
			states.set(state.entityId, state);
		},
		removeState(entityId: string): void {
			states.delete(entityId);
		},

		/** When false, everything else is the last known state. */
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
