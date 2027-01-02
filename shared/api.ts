import { z } from "zod";
import { room } from "./devices.ts";

const power = z.strictObject({ state: z.enum(["on", "off"]) });
/** Nothing to say, but still JSON: see `server/http/commands.ts`. */
const nothing = z.strictObject({});
const component = z.int().min(0).max(255);

/** Written in an address, where everything is text. */
const count = (max: number) =>
	z
		.string()
		.regex(/^\d{1,16}$/)
		.transform(Number)
		.pipe(z.int().min(1).max(max));

/**
 * Calls made by the screens. `:id` is the one of a Home Assistant room or device,
 * never of an entity. The lock can only be locked (F9).
 */
export const api = {
	/** Server-sent events: a full snapshot, then changes (F4). */
	live: { method: "GET", path: "/api/live" },
	/** From the latest event to the oldest, by pages. */
	journal: {
		method: "GET",
		path: "/api/journal",
		query: z.strictObject({
			limit: count(100).default(10),
			/** The `next` of the previous page. */
			before: count(Number.MAX_SAFE_INTEGER).optional(),
		}),
	},
	/**
	 * How to join the Wi-Fi, as an image. Read from UniFi at each call, and not to
	 * be kept: it holds the passphrase.
	 */
	wifiQrCode: { method: "GET", path: "/api/wifi/qr-code" },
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

const journalEvent = z.object({
	id: z.int(),
	entityId: z.string(),
	/** As known now: null once the entity, its device or its room is gone. */
	entityName: z.string().nullable(),
	device: z.object({ id: z.string(), name: z.string() }).nullable(),
	room: room.nullable(),
	/** As Home Assistant gives it, or null when it was not known (C8). */
	value: z.string().nullable(),
	attributes: z.record(z.string(), z.unknown()),
	/** What differs from the previous event: "value", or names of attributes. */
	changes: z.array(z.string()),
	at: z.iso.datetime(),
});

/** Answer of `GET /api/journal`. */
export const journalPage = z.object({
	events: z.array(journalEvent),
	/** Asks for what precedes. Null on the last page. */
	next: z.int().nullable(),
});

export type JournalEvent = z.infer<typeof journalEvent>;
export type JournalPage = z.infer<typeof journalPage>;

/** Body of `GET /api/wifi/qr-code` when there is no image. */
export const wifiQrCodeError = z.object({
	error: z.enum([
		/** 502: UniFi refused, is off, or gives no usable network. */
		"refused",
		/** 503: UniFi is not configured, or Okaeri is stopping. */
		"unavailable",
		/** 504: UniFi did not answer in time. */
		"timeout",
	]),
});

export type WifiQrCodeError = z.infer<typeof wifiQrCodeError>;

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
