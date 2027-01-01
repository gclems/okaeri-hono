import { LightbulbIcon, LightbulbOffIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn, Dialog } from "shanty-ui";
import type { LightBulb, Room } from "#shared/devices.ts";
import { selectCanCommand, useHomeStore } from "../../live/home-store.ts";
import { describeFailure, sendCommand } from "../../live/send-command.ts";
import { useCommand } from "../../live/use-command.ts";
import { useFailureToast } from "../../live/use-failure-toast.ts";
import { BulbColorPicker } from "./bulb-color-picker.tsx";
import { toHsb } from "./color.ts";
import { describeBulb, isRoomOn } from "./lighting.ts";
import { useRoomSwitch } from "./use-room-switch.ts";

type Props = {
	room: Room;
	bulbs: LightBulb[];
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
};

export function RoomDialog({ room, bulbs, isOpen, onOpenChange }: Props) {
	return (
		<Dialog open={isOpen} onOpenChange={onOpenChange}>
			<Dialog.Popup size="xl">
				<Dialog.Header title={`Éclairage – ${room.name}`} />
				<Dialog.Body className="@container">
					<div className="flex flex-col items-center justify-center gap-6 @xl:flex-row">
						<ul className="flex flex-1 flex-wrap justify-center gap-x-6 gap-y-8">
							{bulbs.map((bulb) => (
								<BulbControls key={bulb.id} bulb={bulb} />
							))}
						</ul>
						<RoomButton room={room} isOn={isRoomOn(bulbs)} />
					</div>
				</Dialog.Body>
			</Dialog.Popup>
		</Dialog>
	);
}

function RoomButton({ room, isOn }: { room: Room; isOn: boolean | null }) {
	const { canSwitch, isPending, switchTo } = useRoomSwitch(room, isOn);
	if (isOn === null) return null;
	const isIgnored = !canSwitch || isPending;
	return (
		<button
			type="button"
			className={cn(
				"flex shrink-0 cursor-pointer flex-col items-center rounded-lg p-4 text-2xl",
				"aria-disabled:cursor-default aria-disabled:opacity-50",
				isPending && "animate-pulse motion-reduce:animate-none",
			)}
			aria-disabled={isIgnored}
			onClick={() => isIgnored || switchTo(!isOn)}
		>
			<HugeiconsIcon
				icon={isOn ? LightbulbOffIcon : LightbulbIcon}
				size="3em"
				aria-hidden="true"
			/>
			{isOn ? "Éteindre" : "Allumer"}
			<span className="sr-only"> toute la pièce</span>
		</button>
	);
}

function BulbControls({ bulb }: { bulb: LightBulb }) {
	const { isOn, color, brightness, supportsColor } = bulb.light;
	const { short, full } = describeBulb(bulb);
	const canCommand = useHomeStore(selectCanCommand);
	const warn = useFailureToast();
	const { isPending, send } = useCommand({
		current: String(isOn),
		onFailure: ({ error }) => warn(bulb.name, describeFailure(error)),
	});
	const isIgnored = !canCommand || isPending;
	const circle = cn(
		"text-metric flex size-12 items-center justify-center rounded-full border-3 text-xs font-semibold",
		isOn
			? "border-primary bg-lighting text-black"
			: "border-dashed border-foreground",
	);
	return (
		<li className="flex flex-col items-center gap-y-4">
			<span className="max-w-50 truncate text-center font-semibold">
				{bulb.name}
			</span>
			{isOn === null ? (
				<span className={cn(circle, "opacity-50")}>
					<span aria-hidden="true">{short}</span>
					<span className="sr-only">{full}</span>
				</span>
			) : (
				<button
					type="button"
					className={cn(
						circle,
						"cursor-pointer aria-disabled:cursor-default",
						!canCommand && "opacity-50",
						isPending && "animate-pulse motion-reduce:animate-none",
					)}
					style={{ backgroundColor: color ?? undefined }}
					aria-label={`${full}. ${isOn ? "Éteindre" : "Allumer"}`}
					aria-disabled={isIgnored}
					onClick={() =>
						isIgnored ||
						send(() =>
							sendCommand("setBulb", bulb.id, { state: isOn ? "off" : "on" }),
						)
					}
				>
					<span className={cn(isDark(bulb) && "text-white")}>{short}</span>
				</button>
			)}
			{isOn === null && <span>Injoignable</span>}
			{isOn && (supportsColor || brightness !== null) && (
				<BulbColorPicker bulb={bulb} isDisabled={!canCommand} />
			)}
		</li>
	);
}

/** Deep blues and purples need a light text. */
function isDark({ light }: LightBulb): boolean {
	if (!light.color) return false;
	const { hue, saturation } = toHsb(light);
	return saturation > 60 && hue > 215 && hue < 290;
}
