import { memo } from "react";
import { Card, cn } from "shanty-ui";
import { useShallow } from "zustand/react/shallow";
import type { LightBulb, Room } from "#shared/devices.ts";
import { useHomeStore } from "../../live/home-store.ts";
import {
	countOn,
	describeBulb,
	selectBulbs,
	selectLitRooms,
} from "./lighting.ts";

export function LightingCard({ className }: { className?: string }) {
	const rooms = useHomeStore(useShallow(selectLitRooms));
	return (
		<Card className={className}>
			<Card.Header
				title={
					<>
						<LightBulbIcon />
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
	const bulbs = useHomeStore(useShallow(selectBulbs(room.id)));
	const count = countOn(bulbs);
	return (
		<li className="space-y-1 pb-2">
			<div className="flex items-center justify-between gap-x-3">
				<h3 className="min-w-0 truncate">{room.name}</h3>
				<RoomStatus count={count} />
			</div>
			{count !== 0 && (
				<ul className="flex flex-wrap gap-x-3 gap-y-1">
					{bulbs.map((bulb) => (
						<Bulb key={bulb.id} bulb={bulb} />
					))}
				</ul>
			)}
		</li>
	);
});

function RoomStatus({ count }: { count: number | null }) {
	if (count === null) {
		return (
			<span>
				<span aria-hidden="true">–</span>
				<span className="sr-only">état inconnu</span>
			</span>
		);
	}
	if (count === 0) return <span className="text-sm">Éteint</span>;
	return (
		<span className="shrink-0 rounded-full border-2 border-primary bg-lighting px-2 text-sm text-db-outline">
			{count} {count === 1 ? "allumée" : "allumées"}
		</span>
	);
}

function Bulb({ bulb }: { bulb: LightBulb }) {
	const { isOn, color } = bulb.light;
	const { short, full } = describeBulb(bulb);
	return (
		<li className="flex items-center gap-x-1" title={full}>
			<span
				className={cn(
					"size-3.5 rounded-full border-2",
					// At night, an empty circle needs a lighter edge to be seen.
					isOn ? "border-primary bg-lighting" : "border-foreground",
					isOn === null && "border-dashed",
				)}
				style={{ backgroundColor: color ?? undefined }}
				aria-hidden="true"
			/>
			<span className="text-metric text-xs" aria-hidden="true">
				{short}
			</span>
			<span className="sr-only">{full}</span>
		</li>
	);
}

function LightBulbIcon() {
	return (
		<span className="flex size-10 items-center justify-center rounded-full border-3 border-primary bg-lighting">
			<svg
				viewBox="0 0 24 24"
				className="size-6 fill-db-foreground stroke-db-outline"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
				aria-hidden="true"
			>
				<path d="M9 17c0-2.5-3-3.8-3-7.5a6 6 0 0 1 12 0c0 3.7-3 5-3 7.5Z" />
				<path d="M10 21h4" />
			</svg>
		</span>
	);
}
