import { type ReactNode, useId } from "react";
import { cn, Popover, ScrollArea } from "shanty-ui";
import { Popover as BasePopover } from "shanty-ui/base";
import type {
	DailyForecast,
	HourlyForecast,
	Weather,
} from "#shared/devices.ts";
import { parisDate } from "#shared/paris-date.ts";
import { Measure } from "../../ui/measure.tsx";
import { Meteocon } from "../../ui/meteocon.tsx";
import { useNow } from "../../ui/use-now.ts";
import { describeCondition } from "./conditions.ts";
import { formatShortDate, formatTime, formatWeekday } from "./dates.ts";
import { hourOf, nextDays, upcomingHours } from "./weather.ts";

/** Opens on what is coming, from a button with the current weather. */
export function ForecastPopover({
	weather,
	children,
}: {
	weather: Weather;
	children: ReactNode;
}) {
	return (
		<Popover>
			<Popover.Trigger
				render={<button type="button" />}
				className="w-full cursor-pointer rounded-lg outline-offset-4"
			>
				{children}
				<span className="sr-only">Afficher les prévisions</span>
			</Popover.Trigger>
			<Popover.Popup size="sm">
				<Forecasts weather={weather} />
			</Popover.Popup>
		</Popover>
	);
}

function Forecasts({ weather }: { weather: Weather }) {
	const currentHour = useNow(hourOf);
	const { label, icon } = describeCondition(weather.condition);
	const days = upcomingHours(weather.hourlyForecasts, currentHour);
	const next = nextDays(
		weather.dailyForecasts,
		parisDate(new Date(currentHour)),
	);
	return (
		<div className="max-h-[calc(var(--available-height)-2.5rem)] w-[min(22rem,calc(100vw-5rem))] space-y-4 overflow-y-auto">
			<div className="flex items-center">
				{/* Margins, because the drawing is a little larger than its box. */}
				<Meteocon src={icon} className="m-4 size-8 shrink-0" />
				<div>
					<BasePopover.Title className="text-xl font-semibold">
						{label}
					</BasePopover.Title>
					<p>
						<span className="sr-only">Aujourd’hui, minimum </span>
						<Measure measurement={weather.minTemperature} />
						<span aria-hidden="true"> / </span>
						<span className="sr-only">, maximum </span>
						<Measure measurement={weather.maxTemperature} />
					</p>
				</div>
			</div>
			<Section title="Heure par heure" isEmpty={days.length === 0}>
				<ScrollArea horizontal>
					<ul className="flex gap-x-6">
						{days.map(({ date, hours }) => (
							<li key={date}>
								<div className="text-metric sticky left-0 w-fit text-sm">
									{formatWeekday(date)}
								</div>
								<ul className="flex gap-x-1">
									{hours.map((hour) => (
										<Hour
											key={hour.at}
											hour={hour}
											isCurrent={hourOf(new Date(hour.at)) === currentHour}
										/>
									))}
								</ul>
							</li>
						))}
					</ul>
				</ScrollArea>
			</Section>
			<Section title="Prochains jours" isEmpty={next.length === 0}>
				<ScrollArea
					vertical
					className="*:data-[slot=scroll-area-viewport]:max-h-60"
				>
					<ul className="space-y-2">
						{next.map((day) => (
							<Day key={day.date} day={day} />
						))}
					</ul>
				</ScrollArea>
			</Section>
		</div>
	);
}

function Section({
	title,
	isEmpty,
	children,
}: {
	title: string;
	isEmpty: boolean;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section aria-labelledby={id}>
			<h3 id={id}>{title}</h3>
			{isEmpty ? <p className="text-sm">Pas de prévision.</p> : children}
		</section>
	);
}

function Hour({
	hour: { at, condition, temperature },
	isCurrent,
}: {
	hour: HourlyForecast;
	isCurrent: boolean;
}) {
	const { label, icon } = describeCondition(condition);
	return (
		<li
			className={cn(
				"flex flex-col items-center rounded-lg border-2 px-1.5 py-1",
				isCurrent
					? "border-border bg-primary text-primary-foreground"
					: "border-transparent bg-foreground/10",
			)}
			aria-current={isCurrent ? "time" : undefined}
		>
			<Meteocon src={icon} className="my-2 size-6" />
			<span className="sr-only">{label}</span>
			<span className="text-sm">{formatTime(new Date(at))}</span>
			<Measure measurement={temperature} className="text-sm" />
		</li>
	);
}

function Day({
	day: { date, condition, temperature },
}: {
	day: DailyForecast;
}) {
	const { label, icon } = describeCondition(condition);
	return (
		<li className="flex items-center gap-x-2 rounded-lg bg-foreground/5 px-2 py-1">
			<Meteocon src={icon} className="size-5 shrink-0" />
			<span className="sr-only">{label}</span>
			<span className="flex-1 text-center text-sm">
				{formatShortDate(date)}
			</span>
			<Measure measurement={temperature} />
		</li>
	);
}
