import { serve } from "@hono/node-server";
import type { Hono } from "hono";

export type RunningServer = {
	port: number;
	/** Stops accepting requests, then resolves once connections are closed. */
	stop: () => Promise<void>;
};

const GRACE_PERIOD_MS = 3_000;

export function startServer(app: Hono, port: number): Promise<RunningServer> {
	return new Promise((resolve, reject) => {
		const server = serve({ fetch: app.fetch, port }, (address) => {
			resolve({
				port: address.port,
				stop: () =>
					new Promise((stopped, failed) => {
						const force = setTimeout(() => {
							if ("closeAllConnections" in server) server.closeAllConnections();
						}, GRACE_PERIOD_MS);
						server.close((error) => {
							clearTimeout(force);
							if (error) failed(error);
							else stopped();
						});
					}),
			});
		});
		server.once("error", reject);
	});
}
