import { z } from "zod";
import { device, room } from "./devices.ts";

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

const snapshot = z.object({
	type: z.literal("snapshot"),
	buildId: z.string(),
	home: homeSnapshot,
});

export const liveMessage = z.discriminatedUnion("type", [
	snapshot,
	...homeChange.options,
]);

export type HomeSnapshot = z.infer<typeof homeSnapshot>;
export type HomeChange = z.infer<typeof homeChange>;
export type LiveMessage = z.infer<typeof liveMessage>;

/**
 * Name of the event sent at a fixed pace. It is not an SSE comment, because a
 * browser hides those from the page, which could not notice a dead stream.
 */
export const HEARTBEAT_EVENT = "heartbeat";
export const HEARTBEAT_INTERVAL_MS = 15_000;
