import { PowerOffIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { memo, useState } from "react";
import { Button, Card, cn, Switch } from "shanty-ui";
import { useShallow } from "zustand/react/shallow";
import type { LightBulb, Room } from "#shared/devices.ts";
import { selectCanCommand, useHomeStore } from "../../live/home-store.ts";
import { sendCommand } from "../../live/send-command.ts";
import { useCommand } from "../../live/use-command.ts";
import { useFailureToast } from "../../live/use-failure-toast.ts";
import { AnimatedNumber } from "../../ui/animated-number.tsx";
import lightBulb from "./light-bulb.webp";
import {
	brightnessOf,
	describeBulb,
	describeTurnOffFailure,
	isRoomOn,
	selectBulbs,
	selectLitRooms,
} from "./lighting.ts";
import { RoomDialog } from "./room-dialog.tsx";
import { useRoomSwitch } from "./use-room-switch.ts";

export function LightingCard({ className }: { className?: string }) {
	const rooms = useHomeStore(useShallow(selectLitRooms));
	return (
		<Card className={className}>
			<Card.Header
				title={
					<>
						<img src={lightBulb} alt="" />
						Éclairage
					</>
				}
			/>
			<Card.Body>
				{rooms.length === 0 ? (
					<NoRoom />
				) : (
					<ul className="space-y-4">
						{rooms.map((room) => (
							<RoomLights key={room.id} room={room} />
						))}
					</ul>
				)}
			</Card.Body>
			{rooms.length > 0 && (
				<Card.Footer>
					<TurnOffAll rooms={rooms} />
				</Card.Footer>
			)}
		</Card>
	);
}

function NoRoom() {
	const isLoaded = useHomeStore((state) => state.isLoaded);
	const isConnected = useHomeStore((state) => state.isHomeAssistantConnected);
	if (isLoaded) {
		return (
			<p>
				{isConnected
					? "Aucune lampe dans les pièces de Home Assistant."
					: "En attente de Home Assistant…"}
			</p>
		);
	}
	return (
		<div className="space-y-4">
			<span className="sr-only">Chargement…</span>
			{["w-1/2", "w-2/3", "w-2/5"].map((width) => (
				<div
					key={width}
					className={cn(
						"h-5 animate-pulse rounded-full bg-muted/50 motion-reduce:animate-none",
						width,
					)}
				/>
			))}
		</div>
	);
}

/** Rendered again only when this room or one of its bulbs changes. */
const RoomLights = memo(function RoomLights({ room }: { room: Room }) {
	const [isOpen, setIsOpen] = useState(false);
	const bulbs = useHomeStore(useShallow(selectBulbs(room.id)));
	const isOn = isRoomOn(bulbs);
	const { canSwitch, isPending, switchTo } = useRoomSwitch(room, isOn);
	return (
		<li className="flex items-center gap-x-3 pb-2">
			<button
				type="button"
				className="min-w-0 flex-1 cursor-pointer rounded-md text-left outline-offset-4"
				aria-haspopup="dialog"
				onClick={() => setIsOpen(true)}
			>
				<span className="block truncate">{room.name}</span>
				<span className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
					{bulbs.map((bulb) => (
						<Bulb key={bulb.id} bulb={bulb} isAlone={bulbs.length === 1} />
					))}
				</span>
			</button>
			{isOn === null ? (
				<span>
					<span aria-hidden="true">–</span>
					<span className="sr-only">état inconnu</span>
				</span>
			) : (
				<Switch
					aria-label={`Éclairage ${room.name}`}
					aria-busy={isPending}
					className={cn(
						isPending && "animate-pulse motion-reduce:animate-none",
					)}
					checked={isOn}
					disabled={!canSwitch}
					readOnly={isPending}
					onCheckedChange={switchTo}
				/>
			)}
			<RoomDialog
				room={room}
				bulbs={bulbs}
				isOpen={isOpen}
				onOpenChange={setIsOpen}
			/>
		</li>
	);
});

function Bulb({ bulb, isAlone }: { bulb: LightBulb; isAlone: boolean }) {
	const { isOn, color } = bulb.light;
	const { short, full } = describeBulb(bulb);
	const brightness = brightnessOf(bulb);
	return (
		<span
			className={cn("flex items-center gap-x-1", isOn === null && "opacity-50")}
			title={full}
		>
			<span
				className={cn(
					"size-3.5 rounded-full border-2",
					// At night, an empty circle needs a lighter edge to be seen.
					isOn
						? "border-primary bg-lighting"
						: "border-dashed border-foreground",
				)}
				style={{ backgroundColor: color ?? undefined }}
				aria-hidden="true"
			/>
			{/* The dash in place of the switch already says it for a lone bulb. */}
			{!(isAlone && isOn === null) && (
				<span className="text-metric text-xs" aria-hidden="true">
					{brightness === null ? (
						short
					) : (
						<>
							<AnimatedNumber value={brightness} />%
						</>
					)}
				</span>
			)}
			<span className="sr-only">{full}</span>
		</span>
	);
}

function TurnOffAll({ rooms }: { rooms: Room[] }) {
	const canCommand = useHomeStore(selectCanCommand);
	const warn = useFailureToast();
	const { isPending, send } = useCommand({
		// Rooms go off one by one: only the answer ends the wait.
		current: "",
		onFailure: (failure) =>
			warn(
				"Tout n’est peut-être pas éteint",
				describeTurnOffFailure(failure, rooms),
			),
	});
	return (
		<Button
			variant="light"
			color="destructive"
			className="h-10! w-full"
			disabled={!canCommand || isPending}
			focusableWhenDisabled
			onClick={() => send(() => sendCommand("turnOffAllLights", null, {}))}
		>
			<HugeiconsIcon icon={PowerOffIcon} aria-hidden="true" />
			{isPending ? "Extinction demandée…" : "Tout éteindre"}
		</Button>
	);
}
