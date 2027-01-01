import { z } from "zod";

const power = z.strictObject({ state: z.enum(["on", "off"]) });
/** Nothing to say, but still JSON: see `server/http/commands.ts`. */
const nothing = z.strictObject({});
const component = z.int().min(0).max(255);

/**
 * Calls made by the screens. `:id` is the one of a Home Assistant room or device,
 * never of an entity. The lock can only be locked (F9).
 */
export const api = {
	/** Server-sent events: a full snapshot, then changes (F4). */
	live: { method: "GET", path: "/api/live" },
	setRoomLights: { method: "POST", path: "/api/rooms/:id/lights", body: power },
	turnOffAllLights: {
		method: "POST",
		path: "/api/lights/turn-off",
		body: nothing,
	},
	setBulb: { method: "POST", path: "/api/bulbs/:id/power", body: power },
	/** What is left out does not change. */
	setBulbColor: {
		method: "POST",
		path: "/api/bulbs/:id/color",
		body: z
			.strictObject({
				color: z.tuple([component, component, component]).optional(),
				brightnessPercent: z.int().min(1).max(100).optional(),
			})
			.refine(
				({ color, brightnessPercent }) =>
					color !== undefined || brightnessPercent !== undefined,
				"Expected a color or a brightness",
			),
	},
	lockDoor: { method: "POST", path: "/api/doors/:id/lock", body: nothing },
} as const;

/** Why a command is not known to be done (C3). Without any, the answer is 202. */
const commandFailure = z.enum([
	/** 403: the request comes from another site (C1). */
	"forbidden",
	/** 422: malformed, or refused by the rules of Okaeri. */
	"invalid",
	/** 502: refused by Home Assistant. */
	"refused",
	/** 503: Home Assistant is disconnected, and nothing was sent. */
	"disconnected",
	/** 504: gave up after waiting behind other rooms, and nothing was sent. */
	"busy",
	/** 504: sent, without an answer. It may well have worked. */
	"unconfirmed",
]);

const roomFailure = z.object({ roomId: z.string(), error: commandFailure });

/** Body of any answer but 202. */
export const commandError = z.object({
	error: commandFailure,
	/** Rooms that are not known to be off, after turning off all lights. */
	rooms: z.array(roomFailure).optional(),
});

export type CommandFailure = z.infer<typeof commandFailure>;
export type RoomFailure = z.infer<typeof roomFailure>;
export type CommandError = z.infer<typeof commandError>;

/** Answer of `GET /healthz`. */
export type Health = {
	status: "ok" | "error";
	version: string;
	database: boolean;
	homeAssistant: {
		/**
		 * Connected, and the whole home is loaded. False never fails the check: the
		 * last known state is still served.
		 */
		connected: boolean;
		/** Each count is null until its first load. */
		rooms: number | null;
		devices: number | null;
		entities: number | null;
	};
};
