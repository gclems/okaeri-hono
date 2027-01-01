import { SquareLock02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { Button, Card, cn } from "shanty-ui";
import { useShallow } from "zustand/react/shallow";
import {
	type DoorLock,
	LOCKABLE_STATUSES,
	type LockStatus,
} from "#shared/devices.ts";
import {
	type HomeStore,
	selectCanCommand,
	useHomeStore,
} from "../../live/home-store.ts";
import { sendCommand } from "../../live/send-command.ts";
import {
	afterAnswer,
	describeRequest,
	isSettled,
	LOCK_CONFIRMATION_MS,
	type LockRequest,
} from "./door.ts";
import door from "./images/door.webp";
import jammed from "./images/jammed.webp";
import locked from "./images/locked.webp";
import open from "./images/open.webp";
import unknown from "./images/unknown.webp";

const moving = "animate-pulse motion-reduce:animate-none";

const displays: Record<
	LockStatus,
	{ label: string; image: string; className?: string }
> = {
	locked: { label: "Verrouillée", image: locked },
	locking: { label: "Verrouillage…", image: locked, className: moving },
	unlocked: { label: "Déverrouillée", image: open },
	unlocking: { label: "Déverrouillage…", image: open, className: moving },
	open: { label: "Ouverte", image: open },
	opening: { label: "Ouverture…", image: open, className: moving },
	jammed: { label: "Bloquée", image: jammed, className: "text-destructive" },
	unknown: { label: "État inconnu", image: unknown },
};

const selectDoors = ({ devices }: HomeStore): DoorLock[] =>
	[...devices.values()].filter((device) => device.type === "door_lock");

export function DoorCard({ className }: { className?: string }) {
	const doors = useHomeStore(useShallow(selectDoors));
	const isReady = useHomeStore(
		(state) => state.isLoaded && state.isHomeAssistantConnected,
	);
	return (
		<Card className={className}>
			<Card.Header
				title={
					<>
						<img src={door} alt="" />
						Porte d’entrée
					</>
				}
			/>
			<Card.Body>
				{doors.length === 0 ? (
					<p>{isReady ? "Aucune serrure." : "En attente de la serrure…"}</p>
				) : (
					<ul className="space-y-4">
						{doors.map((item) => (
							<li key={item.id}>
								<Lock door={item} />
							</li>
						))}
					</ul>
				)}
			</Card.Body>
		</Card>
	);
}

/** Shows the lock, and can only lock it (F9). */
function Lock({ door }: { door: DoorLock }) {
	const { status } = door.lock;
	const { label, image, className } = displays[status];
	const canCommand = useHomeStore(selectCanCommand);
	const { request, lock } = useLock(door);
	const isPending = request?.result === "pending";
	const warning = request && describeRequest(request);
	return (
		<div className="flex flex-col items-center gap-y-3">
			<div
				className={cn("flex flex-col items-center gap-y-1", className)}
				aria-live="polite"
			>
				<img src={image} alt="" className="size-14" />
				<span className="font-semibold">{label}</span>
			</div>
			{LOCKABLE_STATUSES.includes(status) && (
				<Button
					variant="light"
					className="h-10! w-full"
					disabled={!canCommand || !door.isRemotelyControllable || isPending}
					focusableWhenDisabled
					onClick={lock}
				>
					<HugeiconsIcon icon={SquareLock02Icon} aria-hidden="true" />
					{isPending ? "Demande envoyée…" : "Verrouiller"}
				</Button>
			)}
			{!door.isRemotelyControllable && (
				<p className="text-sm">Contrôle à distance désactivé</p>
			)}
			{warning && (
				<p role="alert" className="text-center text-sm font-semibold">
					{warning}
				</p>
			)}
		</div>
	);
}

function useLock({ id, lock: { status } }: DoorLock) {
	const [request, setRequest] = useState<LockRequest | null>(null);
	if (request && isSettled(request, status)) setRequest(null);

	const isPending = request?.result === "pending";
	useEffect(() => {
		if (!isPending) return;
		const timer = setTimeout(
			() => setRequest((now) => now && { ...now, result: "late" }),
			LOCK_CONFIRMATION_MS,
		);
		return () => clearTimeout(timer);
	}, [isPending]);

	async function lock(): Promise<void> {
		const sent: LockRequest = { from: status, result: "pending" };
		setRequest(sent);
		const failure = await sendCommand("lockDoor", id, {});
		// By now, the lock may have answered, or the delay may have passed.
		setRequest((now) =>
			now === sent ? afterAnswer(sent, failure?.error ?? null) : now,
		);
	}

	return { request, lock };
}
