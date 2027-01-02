import type { CommandError, CommandFailure } from "#shared/api.ts";
import type { LightBulb, Room } from "#shared/devices.ts";
import { selectDevicesIn, selectRoomsWith } from "../../live/select-devices.ts";
import { describeFailure } from "../../live/send-command.ts";

export const selectLitRooms = selectRoomsWith("light_bulb");

export const selectBulbs = (roomId: string) =>
	selectDevicesIn("light_bulb", roomId);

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

/** In percents, 0 when it is off, null when it is not known. */
export function brightnessOf({ light }: LightBulb): number | null {
	if (light.isOn === false) return 0;
	if (light.isOn === null || light.brightness === null) return null;
	// A dimmed bulb is not an extinguished one.
	return Math.max(1, Math.round(light.brightness * 100));
}

/** Short text of a bulb, and the full sentence for screen readers. */
export function describeBulb(bulb: LightBulb): {
	short: string;
	full: string;
} {
	const { name, light } = bulb;
	const percentage = brightnessOf(bulb);
	if (light.isOn === null) return { short: "–", full: `${name} : injoignable` };
	if (!light.isOn) return { short: "0%", full: `${name} : éteinte` };
	if (percentage === null) {
		return { short: "–", full: `${name} : allumée, luminosité inconnue` };
	}
	return {
		short: `${percentage}%`,
		full: `${name} : allumée, ${percentage} %`,
	};
}
