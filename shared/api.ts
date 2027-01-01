/** Answer of `GET /healthz`. */
export type Health = {
	status: "ok" | "error";
	version: string;
	database: boolean;
};
