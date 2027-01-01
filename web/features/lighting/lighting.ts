import type { CommandError, CommandFailure } from "#shared/api.ts";
import type { LightBulb, Room } from "#shared/devices.ts";
import type { HomeStore } from "../../live/home-store.ts";
import { describeFailure } from "../../live/send-command.ts";

type Home = Pick<HomeStore, "rooms" | "devices">;

const byName = (a: { name: string }, b: { name: string }) =>
	a.name.localeCompare(b.name, "fr", { numeric: true });

const bulbsOf = ({ devices }: Home): LightBulb[] =>
	[...devices.values()].filter((device) => device.type === "light_bulb");

/** Rooms with at least one bulb. Compare shallowly to render only on change. */
export function selectLitRooms(home: Home): Room[] {
	const roomIds = new Set(bulbsOf(home).map(({ roomId }) => roomId));
	return home.rooms.filter(({ id }) => roomIds.has(id)).toSorted(byName);
}

/** Bulbs of one room. Compare shallowly to render only on change. */
export const selectBulbs =
	(roomId: string) =>
	(home: Home): LightBulb[] =>
		bulbsOf(home)
			.filter((bulb) => bulb.roomId === roomId)
			.toSorted(byName);

/** Null when no bulb is known to be on, and at least one is unknown (C8). */
export function countOn(bulbs: LightBulb[]): number | null {
	const count = bulbs.filter(({ light }) => light.isOn).length;
	return count === 0 && bulbs.some(({ light }) => light.isOn === null)
		? null
		: count;
}

/**
 * Whether a room is on, as its switch shows it. Null when no bulb can be reached:
 * a switch would then pretend to know. One unplugged bulb does not take it away.
 */
export function isRoomOn(bulbs: LightBulb[]): boolean | null {
	if (bulbs.every(({ light }) => light.isOn === null)) return null;
	return bulbs.some(({ light }) => light.isOn);
}

/** What to say when some rooms, or all of them, are not known to be off. */
export function describeTurnOffFailure(
	{ error, rooms = [] }: CommandError,
	names: Room[],
): string {
	const nameOf = (roomId: string) =>
		names.find(({ id }) => id === roomId)?.name ?? roomId;
	if (rooms.length === 0) return describeFailure(error);
	return [...Map.groupBy(rooms, (room) => room.error)]
		.map(
			([reason, failed]) =>
				`${failed.map(({ roomId }) => nameOf(roomId)).join(", ")} : ${outcomes[reason]}.`,
		)
		.join(" ");
}

const outcomes: Record<CommandFailure, string> = {
	forbidden: "demande refusée",
	invalid: "demande refusée",
	refused: "refusé par Home Assistant",
	disconnected: "non envoyé, Home Assistant déconnecté",
	busy: "non envoyé, Home Assistant occupé",
	unconfirmed: "non confirmé",
};

/** Short text of a bulb, and the full sentence for screen readers. */
export function describeBulb({ name, light }: LightBulb): {
	short: string;
	full: string;
} {
	if (light.isOn === null) return { short: "–", full: `${name} : injoignable` };
	if (!light.isOn) return { short: "0%", full: `${name} : éteinte` };
	if (light.brightness === null) {
		return { short: "–", full: `${name} : allumée, luminosité inconnue` };
	}
	// A dimmed bulb is not an extinguished one.
	const percentage = Math.max(1, Math.round(light.brightness * 100));
	return {
		short: `${percentage}%`,
		full: `${name} : allumée, ${percentage} %`,
	};
}
