/** Calls made by the screens. */
export const api = {
	/** Server-sent events: a full snapshot, then changes (F4). */
	live: { method: "GET", path: "/api/live" },
} as const;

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
