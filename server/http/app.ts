import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { api, type Health } from "#shared/api.ts";
import { checkHost, type HostOptions } from "./allowed-hosts.ts";
import { type CommandOptions, createCommandRoutes } from "./commands.ts";
import { createJournalHandler, type JournalOptions } from "./journal.ts";
import { createLiveHandler, type LiveOptions } from "./live.ts";
import {
	createWifiQrCodeHandler,
	type WifiQrCodeOptions,
} from "./wifi-qr-code.ts";

export type AppOptions = {
	version: string;
	/** Folder of the compiled front end. */
	webRoot: string;
	checkDatabase: () => void;
	homeAssistantHealth: () => Health["homeAssistant"];
	live: Omit<LiveOptions, "buildId" | "onError">;
	commands: CommandOptions;
	journal: JournalOptions;
	wifiQrCode: WifiQrCodeOptions;
	hosts: HostOptions;
	onError: (message: string, error: unknown) => void;
};

export function createApp(options: AppOptions): Hono {
	const { version, webRoot, checkDatabase, homeAssistantHealth, onError } =
		options;
	const app = new Hono();

	app.onError((error, c) => {
		onError("Request failed", error);
		return c.json({ error: "internal_error" }, 500);
	});

	// First, because it protects every route (C1).
	app.use("*", checkHost(options.hosts));

	app.get("/healthz", (c) => {
		c.header("Cache-Control", "no-store");
		const common = { version, homeAssistant: homeAssistantHealth() };
		try {
			checkDatabase();
			return c.json<Health>({ status: "ok", ...common, database: true });
		} catch (error) {
			onError("Database check failed", error);
			return c.json<Health>(
				{ status: "error", ...common, database: false },
				503,
			);
		}
	});

	// Before any other route of /api, which it protects as well (C1).
	app.route("/", createCommandRoutes(options.commands));
	app.get(
		api.live.path,
		createLiveHandler({ ...options.live, buildId: version, onError }),
	);
	app.get(api.journal.path, createJournalHandler(options.journal));
	app.get(api.wifiQrCode.path, createWifiQrCodeHandler(options.wifiQrCode));

	// An unknown API call must never fall back to the page.
	app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

	app.use("*", async (c, next) => {
		await next();
		// Compiled assets carry a hash in their name, so they never change.
		const isAsset = c.req.path.startsWith("/assets/") && c.res.ok;
		c.header(
			"Cache-Control",
			isAsset ? "public, max-age=31536000, immutable" : "no-cache",
		);
	});
	app.use("*", serveStatic({ root: webRoot }));
	app.get("/assets/*", (c) => c.notFound());
	app.get("*", serveStatic({ root: webRoot, path: "index.html" }));

	return app;
}
