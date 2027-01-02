import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type JournalPage, journalPage } from "#shared/api.ts";
import { type Database, openDatabase } from "../../../server/db/database.ts";
import { createApp } from "../../../server/http/app.ts";
import { startJournal } from "../../../server/journal/journal.ts";
import {
	createJournalStore,
	type JournalStore,
} from "../../../server/journal/journal-store.ts";
import { createHome, hueDevice, stateOf } from "../home/create-home.ts";
import { noSun } from "../sun/no-sun.ts";
import { noNetwork, noWifiQrCode } from "../unifi/no-network.ts";
import { LiveReader } from "./live-reader.ts";

const AT = "2027-01-15T12:00:00.000Z";

let database: Database;
let store: JournalStore;
let stops: (() => void)[];
const onError = vi.fn();

beforeEach(() => {
	database = openDatabase(":memory:");
	store = createJournalStore(database.queries);
	stops = [];
	onError.mockClear();
});

afterEach(() => {
	for (const stop of stops) stop();
	if (stops.length > 0) database.close();
});

const add = (value: string | null, entityId = "light.a") =>
	store.add({
		entityId,
		value,
		attributes: { brightness: 255 },
		changes: ["value"],
		at: AT,
	});

function start() {
	const home = createHome();
	const stopping = new AbortController();
	const journal = startJournal({
		home,
		store,
		log: { info: vi.fn(), error: vi.fn() },
		timings: { batchMs: 10, retryMinMs: 10, retryMaxMs: 10 },
	});
	stops.push(() => stopping.abort(), journal.stop);
	const app = createApp({
		version: "test",
		webRoot: import.meta.dirname,
		checkDatabase: () => {},
		homeAssistantHealth: () => ({ connected: true, ...home.counts() }),
		commands: { home, send: async () => "accepted" },
		journal: { home, journal },
		wifiQrCode: noWifiQrCode,
		live: {
			home,
			sun: noSun,
			network: noNetwork,
			journal,
			stopping: stopping.signal,
		},
		onError,
		hosts: { allowed: [], onRefused: () => {} },
	});
	const get = (query = "") =>
		app.request(`/api/journal${query}`, { headers: { Host: "localhost" } });
	return {
		home,
		app,
		get,
		async read(query = ""): Promise<JournalPage> {
			const response = await get(query);
			expect(response.status).toBe(200);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			return journalPage.strict().parse(await response.json());
		},
	};
}

it("gives the latest events first, with the names of now", async () => {
	add("on");
	add(null, "light.gone");
	const { home, read } = start();
	expect(await read()).toEqual({
		events: [
			{
				id: 2,
				entityId: "light.gone",
				entityName: null,
				device: null,
				room: null,
				value: null,
				attributes: { brightness: 255 },
				changes: ["value"],
				at: AT,
			},
			{
				id: 1,
				entityId: "light.a",
				entityName: "light.a",
				device: { id: "a", name: "Lampe a" },
				room: { id: "salon", name: "Salon" },
				value: "on",
				attributes: { brightness: 255 },
				changes: ["value"],
				at: AT,
			},
		],
		next: null,
	});
	home.setDevices([hueDevice("a", { name: "Lampadaire", areaId: "cave" })]);
	expect((await read()).events[1]).toMatchObject({
		device: { name: "Lampadaire" },
		room: null,
	});
});

it("loses and repeats nothing between pages", async () => {
	// All at the same instant.
	for (let index = 0; index < 25; index += 1) add(String(index));
	const { read } = start();
	const values: (string | null)[] = [];
	let page = await read();
	expect(page.events).toHaveLength(10);
	while (true) {
		values.push(...page.events.map(({ value }) => value));
		// Comes while someone reads.
		add("new");
		if (page.next === null) break;
		page = await read(`?before=${page.next}&limit=5`);
	}
	expect(values).toEqual(Array.from({ length: 25 }, (_, i) => `${24 - i}`));
	expect((await read("?limit=100")).next).toBeNull();
	expect(await read("?before=1")).toEqual({ events: [], next: null });
});

it.each([
	"?limit=0",
	"?limit=101",
	"?limit=-1",
	"?limit=1.5",
	"?limit=1e1",
	"?limit=",
	"?limit=ten",
	"?before=0",
	"?before=99999999999999999999",
	"?before=1%20or%201",
	"?entity=light.a",
])("refuses %s", async (query) => {
	const { get } = start();
	const response = await get(query);
	expect(response.status).toBe(422);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	expect(await response.json()).toEqual({ error: "invalid" });
});

it("C7: a database that fails is an error here, and nowhere else", async () => {
	const { app, get, home } = start();
	const live = await app.request("/api/live", {
		headers: { Host: "localhost" },
	});
	const screen = new LiveReader(live);
	database.queries.run("drop table journal_events");
	const response = await get();
	expect(response.status).toBe(500);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	expect(await response.json()).toEqual({ error: "internal_error" });
	expect(onError).toHaveBeenCalledOnce();
	home.setState(stateOf("light.b", "on"));
	await vi.waitFor(() => expect(screen.messages).toHaveLength(2));
	expect(screen.messages[1]).toMatchObject({ device: { id: "b" } });
});

it("tells the screens once per batch, after the change itself", async () => {
	const { app, home } = start();
	const live = await app.request("/api/live", {
		headers: { Host: "localhost" },
	});
	const screen = new LiveReader(live);
	home.setState(stateOf("light.a", "off"));
	home.setState(stateOf("light.b", "on"));
	await vi.waitFor(() => expect(screen.messages).toHaveLength(4));
	await new Promise((resolve) => setTimeout(resolve, 50));
	expect(screen.messages.map(({ type }) => type)).toEqual([
		"snapshot",
		"device.updated",
		"device.updated",
		"journal.updated",
	]);
	expect(screen.messages[0]).not.toHaveProperty("journal");
	expect(screen.messages[3]).toEqual({ type: "journal.updated" });
});
