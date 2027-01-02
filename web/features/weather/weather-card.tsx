import humidity from "@meteocons/svg/fill/humidity.svg";
import rain from "@meteocons/svg/fill/rain.svg";
import windsock from "@meteocons/svg/fill/windsock.svg";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { Card, cn } from "shanty-ui";
import type { AlertLevel, Measurement, Weather } from "#shared/devices.ts";
import { selectIsHomeKnown, useHomeStore } from "../../live/home-store.ts";
import { Measure } from "../../ui/measure.tsx";
import { Meteocon } from "../../ui/meteocon.tsx";
import { Clock } from "./clock.tsx";
import { describeCondition } from "./conditions.ts";
import cold from "./dinosaurs/cold.webp";
import cosy from "./dinosaurs/cosy.webp";
import sleeping from "./dinosaurs/sleeping.webp";
import { ForecastPopover } from "./forecast-popover.tsx";
import {
	activeRisks,
	type Dinosaur,
	dinosaurAt,
	levelLabels,
	selectWeather,
} from "./weather.ts";
import picture from "./weather.webp";

export function WeatherCard({ className }: { className?: string }) {
	const weather = useHomeStore(selectWeather);
	const isHomeKnown = useHomeStore(selectIsHomeKnown);
	const rainChance = weather?.rainChance ?? null;
	return (
		<div className={cn("relative", className)}>
			{/* Takes the same place before the weather is known. */}
			<Card size="sm">
				<Card.Body className="w-full">
					<div className="flex w-full flex-col gap-4 @md:flex-row">
						<div className="order-2 w-full @md:order-1 @md:flex-1">
							{weather ? (
								<ForecastPopover weather={weather}>
									<CurrentWeather
										{...describeCondition(weather.condition)}
										temperature={weather.temperature}
									/>
								</ForecastPopover>
							) : (
								<CurrentWeather
									icon={describeCondition(null).icon}
									label={
										isHomeKnown ? "Aucune météo" : "En attente de la météo…"
									}
									temperature={null}
								/>
							)}
						</div>
						{/* On a phone, the space below is for the dinosaur. */}
						<ul className="order-3 mb-13 flex justify-center gap-4 @md:order-2 @md:mb-0 @md:flex-col @md:gap-6">
							<Detail
								icon={rain}
								label="Risque de pluie"
								measurement={
									rainChance === null ? null : { value: rainChance, unit: "%" }
								}
							/>
							<Detail
								icon={windsock}
								label="Vent"
								measurement={weather?.windSpeed ?? null}
							/>
							<Detail
								icon={humidity}
								label="Humidité"
								measurement={weather?.humidity ?? null}
							/>
						</ul>
						<div className="order-1 flex w-full flex-col @md:order-3 @md:flex-1">
							<Card.Header
								title={
									<div className="flex w-full flex-row-reverse items-center gap-x-2">
										<img src={picture} alt="" />
										Météo
									</div>
								}
							/>
							<div className="mt-4">
								<Clock />
							</div>
						</div>
					</div>
					{weather && <Risks alert={weather.alert} />}
				</Card.Body>
			</Card>
			<DinosaurPicture
				dinosaur={dinosaurAt(weather?.temperature?.value ?? null)}
			/>
		</div>
	);
}

function CurrentWeather({
	icon,
	label,
	temperature,
}: {
	icon: string;
	label: string;
	temperature: Measurement | null;
}) {
	return (
		<span className="flex flex-col items-center text-center">
			<Meteocon src={icon} className="my-4 size-12" />
			<span className="mb-3">{label}</span>
			<Measure measurement={temperature} className="text-4xl" />
		</span>
	);
}

function Detail({
	icon,
	label,
	measurement,
}: {
	icon: string;
	label: string;
	measurement: Measurement | null;
}) {
	return (
		<li className="flex items-center gap-x-2">
			<Meteocon src={icon} className="size-6" />
			<span className="sr-only">{label}</span>
			<Measure measurement={measurement} />
		</li>
	);
}

const levelColors: Record<AlertLevel, string> = {
	green: "",
	yellow: "bg-weather-alert-yellow text-weather-alert-yellow-foreground",
	orange: "bg-weather-alert-orange text-weather-alert-orange-foreground",
	red: "bg-weather-alert-red text-weather-alert-red-foreground",
};

function Risks({ alert }: Pick<Weather, "alert">) {
	const risks = activeRisks(alert);
	if (risks.length === 0) return null;
	return (
		// Leaves room for the dinosaur on the left.
		<ul
			className="-mt-6 flex flex-wrap justify-end gap-1 pl-14 @md:mt-4"
			aria-label="Vigilance météo"
		>
			{risks.map(({ name, level }) => (
				<li
					key={name}
					className={cn("rounded-full px-2.5 py-0.5", levelColors[level])}
				>
					<span className="font-bold">{name}</span>{" "}
					<span className="text-sm">({levelLabels[level]})</span>
				</li>
			))}
		</ul>
	);
}

const dinosaurs: Record<Dinosaur, { image: string; className: string }> = {
	sleeping: {
		image: sleeping,
		className: "-bottom-2.5 -left-1.5 w-14 @md:w-20",
	},
	cosy: {
		image: cosy,
		className: "-bottom-2 -left-2 w-14 @md:-left-4 @md:w-18",
	},
	cold: {
		image: cold,
		className: "-bottom-2 -left-2 w-14 @md:-left-4 @md:w-18",
	},
};

function DinosaurPicture({ dinosaur }: { dinosaur: Dinosaur | null }) {
	return (
		<AnimatePresence>
			{dinosaur && (
				<m.img
					key={dinosaur}
					src={dinosaurs[dinosaur].image}
					alt=""
					className={cn(
						"pointer-events-none absolute",
						dinosaurs[dinosaur].className,
					)}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1, transition: { duration: 2 } }}
					exit={{ opacity: 0 }}
				/>
			)}
		</AnimatePresence>
	);
}
