import { z } from "zod";
import { device, room } from "./devices.ts";
import { networkState } from "./network.ts";
import { sunPhase } from "./sun.ts";

/** All a screen needs. The `input_*` helpers are left out on purpose (T3). */
const homeSnapshot = z.object({
	/** When false, everything else is the last known state. */
	connected: z.boolean(),
	rooms: z.array(room),
	devices: z.array(device),
});

/** What can follow the snapshot. */
const homeChange = z.discriminatedUnion("type", [
	z.object({ type: z.literal("device.updated"), device }),
	z.object({ type: z.literal("device.removed"), deviceId: z.string() }),
	z.object({ type: z.literal("rooms.updated"), rooms: z.array(room) }),
	z.object({
		type: z.literal("home-assistant.status"),
		/** Connected, and the whole home is loaded. */
		connected: z.boolean(),
	}),
]);

const sunChange = z.object({
	type: z.literal("sun.updated"),
	phases: z.array(sunPhase),
});

const networkChange = z.object({
	type: z.literal("network.updated"),
	network: networkState,
});

/** Without content: only a screen that displays the journal reads it. */
const journalChange = z.object({ type: z.literal("journal.updated") });

const snapshot = z.object({
	type: z.literal("snapshot"),
	buildId: z.string(),
	home: homeSnapshot,
	/** From the past to the future, without the days that are not known. */
	sun: z.array(sunPhase),
	network: networkState,
});

export const liveMessage = z.discriminatedUnion("type", [
	snapshot,
	...homeChange.options,
	sunChange,
	networkChange,
	journalChange,
]);

export type HomeSnapshot = z.infer<typeof homeSnapshot>;
export type HomeChange = z.infer<typeof homeChange>;
export type SunChange = z.infer<typeof sunChange>;
export type NetworkChange = z.infer<typeof networkChange>;
export type JournalChange = z.infer<typeof journalChange>;
export type LiveMessage = z.infer<typeof liveMessage>;

/**
 * Name of the event sent at a fixed pace. It is not an SSE comment, because a
 * browser hides those from the page, which could not notice a dead stream.
 */
export const HEARTBEAT_EVENT = "heartbeat";
export const HEARTBEAT_INTERVAL_MS = 15_000;
