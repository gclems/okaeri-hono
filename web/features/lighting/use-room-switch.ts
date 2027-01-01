import type { Room } from "#shared/devices.ts";
import { selectCanCommand, useHomeStore } from "../../live/home-store.ts";
import { describeFailure, sendCommand } from "../../live/send-command.ts";
import { useCommand } from "../../live/use-command.ts";
import { useFailureToast } from "../../live/use-failure-toast.ts";

/** Turns a whole room on or off. The switch moves when the bulbs do. */
export function useRoomSwitch({ id, name }: Room, isOn: boolean | null) {
	const canSwitch = useHomeStore(selectCanCommand);
	const warn = useFailureToast();
	const { isPending, send } = useCommand({
		current: String(isOn),
		onFailure: ({ error }) => warn(`Éclairage ${name}`, describeFailure(error)),
	});
	return {
		canSwitch,
		isPending,
		switchTo: (on: boolean) =>
			void send(() =>
				sendCommand("setRoomLights", id, { state: on ? "on" : "off" }),
			),
	};
}
