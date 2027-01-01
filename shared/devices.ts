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

/** What a card can display. One more type of device is one more member. */
export const device = z.discriminatedUnion("type", [lightBulb]);

export type Room = z.infer<typeof room>;
export type LightBulb = z.infer<typeof lightBulb>;
export type Device = z.infer<typeof device>;
