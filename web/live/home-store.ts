import { create } from "zustand";
import type { Device, Room } from "#shared/devices.ts";
import type { LiveMessage } from "#shared/live-messages.ts";
import type { NetworkState } from "#shared/network.ts";
import type { SunPhase } from "#shared/sun.ts";
import type { Link } from "./live-stream.ts";

export type HomeStore = {
	/** Between this screen and the server. */
	link: Link;
	/** False until the first snapshot: nothing is known yet. */
	isLoaded: boolean;
	isHomeAssistantConnected: boolean;
	rooms: Room[];
	devices: ReadonlyMap<string, Device>;
	/** Around today, in order. Not displayed yet. */
	sunPhases: SunPhase[];
	/** With when it came, as `performance.now()` says. Null until known. */
	network: (NetworkState & { receivedAt: number }) | null;
	/**
	 * Changes when the journal may have: it does so itself, or the stream was cut
	 * and could have missed it.
	 */
	journalRevision: number;
};

/** Without both links, a command would not leave, or its effect not be seen. */
export const selectCanCommand = ({
	link,
	isLoaded,
	isHomeAssistantConnected,
}: HomeStore): boolean =>
	link === "open" && isLoaded && isHomeAssistantConnected;

/** The whole home is known: a device that is not there does not exist. */
export const selectIsHomeKnown = ({
	isLoaded,
	isHomeAssistantConnected,
}: HomeStore): boolean => isLoaded && isHomeAssistantConnected;

/** What a message changes. Everything else keeps its identity. */
export function applyMessage(
	state: HomeStore,
	message: LiveMessage,
	now = performance.now(),
): Partial<HomeStore> {
	switch (message.type) {
		case "snapshot":
			return {
				isLoaded: true,
				isHomeAssistantConnected: message.home.connected,
				rooms: message.home.rooms,
				devices: new Map(
					message.home.devices.map((device) => [device.id, device]),
				),
				sunPhases: message.sun,
				network: { ...message.network, receivedAt: now },
				journalRevision: state.journalRevision + 1,
			};
		case "device.updated":
			return {
				devices: new Map(state.devices).set(message.device.id, message.device),
			};
		case "device.removed": {
			const devices = new Map(state.devices);
			devices.delete(message.deviceId);
			return { devices };
		}
		case "rooms.updated":
			return { rooms: message.rooms };
		case "sun.updated":
			return { sunPhases: message.phases };
		case "network.updated":
			return { network: { ...message.network, receivedAt: now } };
		case "journal.updated":
			return { journalRevision: state.journalRevision + 1 };
		case "home-assistant.status":
			return { isHomeAssistantConnected: message.connected };
	}
}

export const useHomeStore = create<HomeStore>(() => ({
	link: "connecting",
	isLoaded: false,
	isHomeAssistantConnected: false,
	rooms: [],
	devices: new Map(),
	sunPhases: [],
	network: null,
	journalRevision: 0,
}));
