import {
	ElectricPlugsIcon,
	Plug01Icon,
	RoadIcon,
	UnplugIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Card, cn, Separator } from "shanty-ui";
import { useShallow } from "zustand/react/shallow";
import type { Car } from "#shared/devices.ts";
import { useHomeStore } from "../../live/home-store.ts";
import { selectDevices } from "../../live/select-devices.ts";
import { formatNumber } from "../../ui/format.ts";
import { Measure } from "../../ui/measure.tsx";
import { RollingNumber } from "../../ui/rolling-number.tsx";
import { Unknown } from "../../ui/unknown.tsx";
import { type ChargeLevel, describeCharge, levelOf } from "./car.ts";
import { CarMap } from "./car-map.tsx";
import renault4 from "./renault-4.webp";

const selectCars = selectDevices("car");

const textColors: Record<ChargeLevel, string> = {
	low: "text-db text-destructive!",
	medium: "text-db text-warning!",
	good: "text-db text-info!",
	high: "text-db text-success!",
	unknown: "",
};
const barColors: Record<ChargeLevel, string> = {
	low: "bg-destructive",
	medium: "bg-warning",
	good: "bg-info",
	high: "bg-success",
	unknown: "",
};

/** One card per car, and none without a car. */
export function CarCards({ className }: { className?: string }) {
	const cars = useHomeStore(useShallow(selectCars));
	return cars.map((car) => (
		<Card key={car.id} className={cn("@container", className)}>
			<Card.Header
				title={
					<>
						<img src={renault4} alt="" />
						<span className="min-w-0 truncate capitalize">{car.name}</span>
					</>
				}
			/>
			<Card.Body className="flex flex-col gap-3 @lg:flex-row-reverse">
				<CarDetails car={car} />
				{car.coordinates && (
					<CarMap
						coordinates={car.coordinates}
						isCharging={car.isCharging === true}
					/>
				)}
			</Card.Body>
		</Card>
	));
}

function CarDetails({ car }: { car: Car }) {
	const { plug, charge, remaining } = describeCharge(car);
	const plugIcon = car.isCharging ? ElectricPlugsIcon : Plug01Icon;
	return (
		<div className="min-w-0 text-sm @lg:flex-1">
			<Battery car={car} />
			<div className="mt-4 flex flex-wrap items-center justify-between gap-x-3">
				<p className="flex items-center gap-x-1.5 font-semibold">
					<HugeiconsIcon
						icon={car.isPlugged === false ? UnplugIcon : plugIcon}
						size="1rem"
						aria-hidden="true"
					/>
					{plug}
				</p>
				{charge && <p>{charge}</p>}
			</div>
			{remaining && (
				<p className="flex items-center justify-between pl-5.5 text-xs">
					<span className="font-semibold">Temps restant</span>
					<span className="text-metric">
						{car.remainingChargingMinutes === null ? (
							remaining
						) : (
							<RollingNumber
								value={car.remainingChargingMinutes}
								text={remaining}
							/>
						)}
					</span>
				</p>
			)}
			<Separator className="my-2 bg-border/50" />
			<p className="flex flex-wrap items-center justify-between gap-x-3">
				<span className="flex items-center gap-x-1.5 font-semibold">
					<HugeiconsIcon icon={RoadIcon} size="1rem" aria-hidden="true" />
					Kilométrage
				</span>
				<Measure measurement={car.mileage} isRolling className="text-lg" />
			</p>
			{car.isFlapOpen && (
				<p
					className={cn(
						"mt-4",
						car.isPlugged === false && "text-xl font-semibold text-destructive",
					)}
				>
					Trappe de charge ouverte
				</p>
			)}
		</div>
	);
}

function Battery({ car: { battery, range, isCharging } }: { car: Car }) {
	const level = levelOf(battery);
	return (
		<>
			<div className="flex items-baseline justify-between gap-x-3">
				<p
					className={cn(
						"text-metric text-2xl font-semibold",
						textColors[level],
					)}
				>
					<span className="sr-only">Batterie</span>
					{battery === null ? <Unknown /> : <>{formatNumber(battery)}&nbsp;%</>}
				</p>
				<p>
					<span className="sr-only">Autonomie</span>
					{range && <span className="text-metric text-lg">~</span>}
					<Measure measurement={range} isRolling className="text-lg" />
				</p>
			</div>
			<div
				className="h-4 overflow-hidden rounded-full border-3 border-primary"
				aria-hidden="true"
			>
				<div
					className={cn(
						"relative h-full overflow-hidden rounded-full",
						barColors[level],
						battery !== null &&
							battery > 0 &&
							battery < 100 &&
							"border-r-3 border-primary",
						isCharging && "motion-safe:animate-charging-glow",
					)}
					style={{ width: `${battery ?? 0}%` }}
				>
					{isCharging && (
						<div className="absolute inset-y-0 -left-1/8 w-1/8 animate-charging bg-linear-to-r from-transparent via-white to-transparent motion-reduce:hidden" />
					)}
				</div>
			</div>
		</>
	);
}
