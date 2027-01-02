import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHomeState } from "../../server/home/home-state.ts";
import { createApp } from "../../server/http/app.ts";
import { noJournal } from "./journal/no-journal.ts";
import { noSun } from "./sun/no-sun.ts";
import { noNetwork, noWifiQrCode } from "./unifi/no-network.ts";

let webRoot: string;

beforeAll(() => {
	webRoot = mkdtempSync(join(tmpdir(), "okaeri-web-"));
	mkdirSync(join(webRoot, "assets"));
	writeFileSync(join(webRoot, "index.html"), "<title>Okaeri</title>");
	writeFileSync(join(webRoot, "assets/app-123.js"), "export {};");
});

afterAll(() => rmSync(webRoot, { recursive: true }));

const homeAssistant = {
	connected: false,
	rooms: 2,
	devices: null,
	entities: null,
};

function app(checkDatabase = () => {}, onError = vi.fn()) {
	return createApp({
		version: "test",
		webRoot,
		checkDatabase,
		homeAssistantHealth: () => homeAssistant,
		commands: { home: createHomeState(), send: async () => "accepted" },
		journal: { home: createHomeState(), journal: noJournal },
		wifiQrCode: noWifiQrCode,
		live: {
			home: createHomeState(),
			sun: noSun,
			network: noNetwork,
			journal: noJournal,
			stopping: new AbortController().signal,
		},
		onError,
		hosts: { allowed: [], onRefused: () => {} },
	});
}

const get = (path: string, from = app()) =>
	from.request(path, { headers: { Host: "localhost" } });

describe("/healthz", () => {
	it("stays healthy, and says so, while Home Assistant is down", async () => {
		const response = await get("/healthz");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			status: "ok",
			version: "test",
			database: true,
			homeAssistant,
		});
	});

	it("fails and logs when the database cannot be read", async () => {
		const onError = vi.fn();
		const broken = () => {
			throw new Error("disk failure");
		};
		const response = await get("/healthz", app(broken, onError));
		expect(response.status).toBe(503);
		expect(await response.text()).not.toContain("disk failure");
		expect(onError).toHaveBeenCalledOnce();
	});
});

describe("front end", () => {
	it.each(["/", "/settings/home-architect"])(
		"serves the page on %s without caching it",
		async (path) => {
			const response = await get(path);
			expect(response.status).toBe(200);
			expect(await response.text()).toContain("Okaeri");
			expect(response.headers.get("Cache-Control")).toBe("no-cache");
		},
	);

	it("caches compiled assets for good", async () => {
		const response = await get("/assets/app-123.js");
		expect(response.headers.get("Content-Type")).toContain("javascript");
		expect(response.headers.get("Cache-Control")).toContain("immutable");
	});

	it("answers 404 for a missing asset or API route", async () => {
		const asset = await get("/assets/old-999.js");
		expect(asset.status).toBe(404);
		expect(asset.headers.get("Cache-Control") ?? "").not.toContain("immutable");

		const api = await get("/api/unknown");
		expect(api.status).toBe(404);
		expect(await api.json()).toEqual({ error: "not_found" });
	});
});
