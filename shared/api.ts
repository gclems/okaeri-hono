/** Answer of `GET /healthz`. */
export type Health = {
	status: "ok" | "error";
	version: string;
	database: boolean;
	homeAssistant: {
		/** False never fails the check: the last known state is still served. */
		connected: boolean;
		/** Each count is null until its first load. */
		rooms: number | null;
		devices: number | null;
		entities: number | null;
	};
};
