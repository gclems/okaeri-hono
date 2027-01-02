import { DashboardSpeed01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import humidity from "@meteocons/svg/fill/humidity.svg";
import thermometer from "@meteocons/svg/fill/thermometer.svg";
import * as m from "motion/react-m";
import { useState } from "react";
import { Card, cn } from "shanty-ui";
import { useShallow } from "zustand/react/shallow";
import type { ClimateSensor, Room } from "#shared/devices.ts";
import { selectIsHomeKnown, useHomeStore } from "../../live/home-store.ts";
import { selectDevicesIn, selectRoomsWith } from "../../live/select-devices.ts";
import { Carousel } from "../../ui/carousel.tsx";
import { Measure } from "../../ui/measure.tsx";
import { Meteocon } from "../../ui/meteocon.tsx";
import { Presence } from "../../ui/motion-settings.tsx";
import { isPageHidden } from "../../ui/page-hidden.ts";
import { findDiscomfort } from "./comfort.ts";
import comfort from "./comfort.webp";

const selectRooms = selectRoomsWith("climate_sensor");

export function ComfortCard({ className }: { className?: string }) {
	const rooms = useHomeStore(useShallow(selectRooms));
	const isHomeKnown = useHomeStore(selectIsHomeKnown);
	const [position, setPosition] = useState(0);
	// Rooms can disappear while the last one is in view.
	const index = Math.min(position, Math.max(0, rooms.length - 1));
	return (
		<Card className={className}>
			<Card.Header
				title={
					<>
						<img src={comfort} alt="" />
						Confort
						<RoomName room={rooms[index]} />
					</>
				}
			/>
			<Card.Body>
				{rooms.length === 0 ? (
					<p>{isHomeKnown ? "Aucun capteur." : "En attente des capteurs…"}</p>
				) : (
					<Carousel
						label="Confort par pièce"
						slides={rooms.map((room) => ({
							id: room.id,
							name: room.name,
							content: <RoomClimate room={room} />,
						}))}
						index={index}
						onIndexChange={setPosition}
					/>
				)}
			</Card.Body>
		</Card>
	);
}

/** Each slide also names its room, for screen readers. */
function RoomName({ room }: { room: Room | undefined }) {
	// A name that comes back is a new one: see `roll`, in rolling.ts.
	const [shown, setShown] = useState({ roomId: room?.id, appearance: 0 });
	if (room?.id !== shown.roomId) {
		const isNew = !isPageHidden();
		setShown({
			roomId: room?.id,
			appearance: shown.appearance + (isNew ? 1 : 0),
		});
	}
	return (
		<span
			className="ml-auto grid min-w-0 grid-cols-1 justify-items-end text-base font-normal text-foreground text-shadow-none"
			aria-hidden="true"
		>
			<Presence initial={false}>
				{room && (
					<m.span
						key={shown.appearance}
						className="col-start-1 row-start-1 max-w-full truncate"
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -8 }}
						transition={{ duration: 0.3, ease: "easeOut" }}
					>
						{room.name}
					</m.span>
				)}
			</Presence>
		</span>
	);
}

function RoomClimate({ room }: { room: Room }) {
	const sensors = useHomeStore(
		useShallow(selectDevicesIn("climate_sensor", room.id)),
	);
	return (
		<div className="space-y-4">
			<h3 className="sr-only">{room.name}</h3>
			{sensors.map((sensor) => (
				<div key={sensor.id}>
					{sensors.length > 1 && (
						<p className="truncate text-center text-xs">{sensor.name}</p>
					)}
					<Climate sensor={sensor} />
				</div>
			))}
		</div>
	);
}

function Climate({ sensor }: { sensor: ClimateSensor }) {
	const discomfort = findDiscomfort(sensor.temperature);
	return (
		<>
			<p className="flex min-h-12 items-center justify-center gap-x-1">
				<Meteocon src={thermometer} className="size-8" />
				<span className="sr-only">Température</span>
				<Measure
					measurement={sensor.temperature}
					decimals={1}
					isRolling
					className={cn(
						"text-2xl",
						discomfort === "hot" && "text-temperature-excessive",
						discomfort === "cold" && "text-temperature-low",
					)}
				/>
				{discomfort && (
					<span className="sr-only">
						{discomfort === "hot" ? "trop élevée" : "trop basse"}
					</span>
				)}
			</p>
			<div className="flex flex-wrap justify-around gap-x-3 gap-y-1">
				<p className="flex items-center gap-x-1">
					<Meteocon src={humidity} className="size-5" />
					<span className="sr-only">Humidité</span>
					<Measure measurement={sensor.humidity} decimals={1} isRolling />
				</p>
				<p className="flex items-center gap-x-1">
					<HugeiconsIcon
						icon={DashboardSpeed01Icon}
						size="1rem"
						aria-hidden="true"
					/>
					<span className="sr-only">Pression</span>
					<Measure measurement={sensor.pressure} isRolling />
				</p>
			</div>
		</>
	);
}
