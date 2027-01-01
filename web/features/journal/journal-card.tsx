import { useEffect, useState } from "react";
import { Card, cn } from "shanty-ui";
import type { JournalEvent } from "#shared/api.ts";
import { parisDate } from "#shared/paris-date.ts";
import { useHomeStore } from "../../live/home-store.ts";
import { UNKNOWN } from "../../ui/format.ts";
import { Unknown } from "../../ui/unknown.tsx";
import { useNow } from "../../ui/use-now.ts";
import comfort from "../comfort/comfort.webp";
import lightBulb from "../lighting/light-bulb.webp";
import { followJournal, type JournalView } from "./follow-journal.ts";
import { describeChange, domainOf, formatInstant } from "./journal.ts";
import journal from "./journal.webp";
import { readJournal } from "./read-journal.ts";

const DISPLAYED_EVENTS = 10;

const icons = new Map([
	["light", lightBulb],
	["sensor", comfort],
]);

/** The latest changes of the home. Reads them only while displayed. */
export function JournalCard() {
	const view = useJournal();
	return (
		<Card>
			<Card.Header
				title={
					<>
						<img src={journal} alt="" />
						Historique
					</>
				}
			/>
			<Card.Body>
				<JournalEvents {...view} />
			</Card.Body>
		</Card>
	);
}

function useJournal(): JournalView<JournalEvent> {
	const [view, setView] = useState<JournalView<JournalEvent>>({
		events: null,
		hasFailed: false,
	});
	useEffect(() => {
		const { refresh, stop } = followJournal(
			() => readJournal(DISPLAYED_EVENTS),
			setView,
		);
		refresh();
		const unsubscribe = useHomeStore.subscribe((state, previous) => {
			if (state.journalRevision !== previous.journalRevision) refresh();
		});
		return () => {
			unsubscribe();
			stop();
		};
	}, []);
	return view;
}

export function JournalEvents({
	events,
	hasFailed,
}: JournalView<JournalEvent>) {
	const today = useNow(parisDate);
	if (!events) {
		return (
			<p>
				{hasFailed ? "Historique indisponible." : "En attente de l’historique…"}
			</p>
		);
	}
	return (
		<>
			{hasFailed && (
				<p className="mb-2">Historique indisponible : il peut être ancien.</p>
			)}
			{events.length === 0 && <p>Aucun événement</p>}
			<ul className="space-y-2">
				{events.map((event) => (
					<EventLine key={event.id} event={event} today={today} />
				))}
			</ul>
		</>
	);
}

function EventLine({ event, today }: { event: JournalEvent; today: string }) {
	const { room, device, entityName, at } = event;
	const icon = icons.get(domainOf(event.entityId));
	const description = describeChange(event);
	return (
		<li className="flex items-center gap-x-2 text-sm">
			<span className="size-4 shrink-0 overflow-hidden rounded-full border-2 border-primary">
				{icon && <img src={icon} alt="" className="h-6 max-w-none" />}
			</span>
			{/* A long name is cut before what happened. */}
			<span className="min-w-0 truncate">
				{room && <span className="capitalize">{room.name} </span>}
				{device && <span className="capitalize">{device.name} </span>}
				<span
					className={cn("text-muted-foreground", entityName && "capitalize")}
				>
					{entityName ?? "Entité inconnue"}
				</span>
			</span>
			<span className="max-w-1/2 shrink-0 truncate">
				{description === UNKNOWN ? <Unknown /> : description}
			</span>
			<span className="min-w-2 flex-1 border-b border-dotted" />
			<time dateTime={at} className="shrink-0 text-xs text-muted-foreground">
				{formatInstant(at, today)}
			</time>
		</li>
	);
}
