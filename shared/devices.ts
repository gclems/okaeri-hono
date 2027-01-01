import { z } from "zod";

/** Every id is the one Home Assistant uses (F3). */
const id = z.string().min(1);

export const room = z.object({ id, name: z.string() });

/** A light bulb. Every null means "not known", and is displayed as "–" (C8). */
export const lightBulb = z.object({
	type: z.literal("light_bulb"),
	id,
	name: z.string(),
	roomId: id.nullable(),
	light: z.object({
		entityId: id,
		/** Null when the bulb cannot be reached, which is not the same as off. */
		isOn: z.boolean().nullable(),
		/** From 0 to 1. Only known while the bulb is on. */
		brightness: z.number().min(0).max(1).nullable(),
		/** CSS color. Only known while the bulb is on. */
		color: z
			.string()
			.regex(/^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/)
			.nullable(),
		supportsColor: z.boolean().nullable(),
	}),
});

/** As Home Assistant names them. Anything else is unknown, and never a guess. */
export const lockStatus = z.enum([
	"locked",
	"locking",
	"unlocked",
	"unlocking",
	"open",
	"opening",
	"jammed",
	"unknown",
]);

/** A lock that Okaeri can lock, and only that (F9). */
export const doorLock = z.object({
	type: z.literal("door_lock"),
	id,
	name: z.string(),
	roomId: id.nullable(),
	lock: z.object({
		entityId: id,
		status: lockStatus,
		changedBy: z.string().nullable(),
	}),
	/** False when the lock itself is set to ignore Home Assistant. */
	isRemotelyControllable: z.boolean(),
	/** From 0 to 100. */
	battery: z.number().min(0).max(100).nullable(),
});

/** Statuses from which locking makes sense. */
export const LOCKABLE_STATUSES: readonly LockStatus[] = [
	"unlocked",
	"open",
	"jammed",
];

/** What a card can display. One more type of device is one more member. */
export const device = z.discriminatedUnion("type", [lightBulb, doorLock]);

export type Room = z.infer<typeof room>;
export type LightBulb = z.infer<typeof lightBulb>;
export type LockStatus = z.infer<typeof lockStatus>;
export type DoorLock = z.infer<typeof doorLock>;
export type Device = z.infer<typeof device>;
