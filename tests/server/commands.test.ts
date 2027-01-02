import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commandError } from "#shared/api.ts";
import { createHomeState } from "../../server/home/home-state.ts";
import {
	type HomeAssistant,
	startHomeAssistant,
} from "../../server/home-assistant/client.ts";
import {
	defaultTimings,
	type Timings,
} from "../../server/home-assistant/timings.ts";
import { createApp } from "../../server/http/app.ts";
import {
	FakeHomeAssistant,
	state,
	TOKEN,
} from "./home-assistant/fake-home-assistant.ts";
import { noJournal } from "./journal/no-journal.ts";
import { noSun } from "./sun/no-sun.ts";
import { noNetwork, noWifiQrCode } from "./unifi/no-network.ts";

const HOST = "okaeri.example.ts.net";

let fake: FakeHomeAssistant;
let client: HomeAssistant | undefined;
let stopping: AbortController;

const hue = (id: string, area: string) => ({
	id,
	name: id,
	area_id: area,
	manufacturer: "Philips",
});

beforeEach(async () => {
	stopping = new AbortController();
	fake = new FakeHomeAssistant();
	fake.home = {
		areas: ["salon", "bureau", "cave", "cellier"].map((id) => ({
			area_id: id,
			name: id,
		})),
		devices: [
			hue("color", "salon"),
			hue("white", "bureau"),
			hue("lost", "cave"),
			{
				id: "door",
				name: "Porte",
				area_id: "salon",
				manufacturer: "Aqara",
				model: "Aqara Smart Lock U200",
			},
		],
		entities: [
			{ entity_id: "light.color", device_id: "color", name: "Couleur" },
			{ entity_id: "light.white", device_id: "white", name: "Blanche" },
			{ entity_id: "light.lost", device_id: "lost", name: "Perdue" },
			{ entity_id: "lock.porte", device_id: "door", name: "Porte" },
			{
				entity_id: "select.porte_mode_de_fonctionnement",
				device_id: "door",
				name: "Mode",
			},
		],
		states: [
			state("light.color", "off", { supported_color_modes: ["xy"] }),
			state("light.white", "on", { supported_color_modes: ["color_temp"] }),
			state("light.lost", "unavailable"),
			state("lock.porte", "unlocked"),
			state("select.porte_mode_de_fonctionnement", "normal"),
		],
	};
	await fake.start();
});

afterEach(async () => {
	stopping.abort();
	await client?.stop();
	client = undefined;
	await fake.stop();
});

async function start(overrides: Partial<Timings> = {}) {
	const home = createHomeState();
	const log = { info: vi.fn(), error: vi.fn() };
	const homeAssistant = startHomeAssistant({
		url: fake.url,
		token: TOKEN,
		home,
		log,
		timings: {
			...defaultTimings,
			retryMinMs: 5,
			retryMaxMs: 20,
			coalesceMs: 1,
			...overrides,
		},
	});
	client = homeAssistant;
	const app = createApp({
		version: "test",
		webRoot: import.meta.dirname,
		checkDatabase: () => {},
		homeAssistantHealth: () => ({ connected: true, ...home.counts() }),
		commands: { home, send: homeAssistant.send },
		journal: { home, journal: noJournal },
		wifiQrCode: noWifiQrCode,
		live: {
			home,
			sun: noSun,
			network: noNetwork,
			journal: noJournal,
			stopping: stopping.signal,
		},
		onError: log.error,
		hosts: { allowed: [], onRefused: () => {} },
	});
	const connected = () =>
		vi.waitFor(() => expect(home.isConnected()).toBe(true));
	await connected();
	return {
		app,
		home,
		log,
		connected,
		/** Status, error if any, and rooms if any. */
		async post(path: string, body: unknown = {}) {
			const response = await app.request(path, {
				method: "POST",
				headers: { Host: HOST, "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const text = await response.text();
			if (response.status === 202) {
				expect(text).toBe("");
				return [202];
			}
			const { error, rooms } = commandError.parse(JSON.parse(text));
			return rooms ? [response.status, error, rooms] : [response.status, error];
		},
	};
}

const LOCK = "/api/doors/door/lock";

const roomScript = (area: string, value: string) => ({
	domain: "script",
	service: "synchronized_lights_toggle",
	service_data: { area, state: value },
});

it.each([
	["/api/rooms/salon/lights", { state: "on" }, roomScript("salon", "on")],
	[
		"/api/bulbs/color/power",
		{ state: "on" },
		{
			domain: "light",
			service: "turn_on",
			target: { entity_id: "light.color" },
		},
	],
	[
		"/api/bulbs/white/power",
		{ state: "off" },
		{
			domain: "light",
			service: "turn_off",
			target: { entity_id: "light.white" },
		},
	],
	[
		"/api/bulbs/color/color",
		{ color: [255, 128, 0], brightnessPercent: 40 },
		{
			domain: "script",
			service: "light_set_color",
			service_data: {
				entity: "light.color",
				color: [255, 128, 0],
				brightness_pct: 40,
			},
		},
	],
	[
		"/api/bulbs/white/color",
		{ brightnessPercent: 1 },
		{
			domain: "script",
			service: "light_set_color",
			service_data: { entity: "light.white", brightness_pct: 1 },
		},
	],
	[
		LOCK,
		{},
		{ domain: "lock", service: "lock", target: { entity_id: "lock.porte" } },
	],
])("C3: 202 for %s %j, once accepted", async (path, body, call) => {
	const { post } = await start();
	expect(await post(path, body)).toEqual([202]);
	expect(fake.serviceCalls).toEqual([call]);
});

it.each([
	["an unknown room", "/api/rooms/grenier/lights", { state: "on" }],
	["a room without bulbs", "/api/rooms/cellier/lights", { state: "on" }],
	["another state", "/api/rooms/salon/lights", { state: "dim" }],
	["no state", "/api/rooms/salon/lights", {}],
	["an unknown bulb", "/api/bulbs/none/power", { state: "on" }],
	["an entity", "/api/bulbs/light.color/power", { state: "on" }],
	["a bulb out of reach", "/api/bulbs/lost/power", { state: "on" }],
	["a lock taken for a bulb", "/api/bulbs/door/power", { state: "on" }],
	["a color for white", "/api/bulbs/white/color", { color: [1, 2, 3] }],
	["half a color", "/api/bulbs/color/color", { color: [255, 0] }],
	["too much color", "/api/bulbs/color/color", { color: [256, 0, 0] }],
	["less than no color", "/api/bulbs/color/color", { color: [0, -1, 0] }],
	["no change", "/api/bulbs/color/color", {}],
	["no brightness", "/api/bulbs/color/color", { brightnessPercent: 0 }],
	["too bright", "/api/bulbs/color/color", { brightnessPercent: 101 }],
	["a bulb taken for a door", "/api/doors/color/lock", {}],
	["an extra field", LOCK, { entity: "light.color" }],
	["something else than an object", LOCK, null],
	["a long body", LOCK, { text: "x".repeat(2_000) }],
])("C3: 422 for %s, and nothing is sent", async (_, path, body) => {
	const { post } = await start();
	expect(await post(path, body)).toEqual([422, "invalid"]);
	expect(fake.serviceCalls).toEqual([]);
});

it.each([
	"locked",
	"locking",
	"unlocking",
	"opening",
	"unknown",
	"unavailable",
])("C3: 422 to lock a door that is %s", async (status) => {
	fake.change("lock.porte", status);
	const { post } = await start();
	expect(await post(LOCK)).toEqual([422, "invalid"]);
	expect(fake.serviceCalls).toEqual([]);
});

it.each(["unlocked", "open", "jammed"])(
	"locks a door that is %s",
	async (status) => {
		fake.change("lock.porte", status);
		const { post } = await start();
		expect(await post(LOCK)).toEqual([202]);
		expect(fake.serviceCalls).toHaveLength(1);
	},
);

it("C3: 422 when the lock refuses to be controlled remotely", async () => {
	fake.change("select.porte_mode_de_fonctionnement", "no_remote_lock_unlock");
	const { post } = await start();
	expect(await post(LOCK)).toEqual([422, "invalid"]);
	expect(fake.serviceCalls).toEqual([]);
});

it("C3: 502 when Home Assistant refuses, and keeps its reasons", async () => {
	fake.onService = (_, __, refuse) =>
		refuse("home_assistant_error", "Something private");
	const { post, log } = await start();
	expect(await post(LOCK)).toEqual([502, "refused"]);
	const logged = JSON.stringify(log.error.mock.calls);
	expect(logged).toContain("Something private");
	expect(logged).not.toContain(TOKEN);
});

it("C3: 504 without an answer, which closes nothing", async () => {
	fake.onService = () => {};
	const { post, home } = await start({ commandTimeoutMs: 30 });
	expect(await post(LOCK)).toEqual([504, "unconfirmed"]);
	// Home Assistant is slow, not gone: it still answers pings.
	expect(home.isConnected()).toBe(true);
	expect(fake.connections).toBe(1);
});

it("C3: 504 when the connection is lost after sending", async () => {
	fake.onService = () => void fake.stop();
	const { post } = await start();
	expect(await post(LOCK)).toEqual([504, "unconfirmed"]);
	expect(fake.serviceCalls).toHaveLength(1);
});

it("F10: 503 during an outage, and nothing is sent afterwards", async () => {
	const { post, home, connected } = await start();
	await fake.stop();
	await vi.waitFor(() => expect(home.isConnected()).toBe(false));
	const disconnected = [503, "disconnected"];
	expect(await post(LOCK)).toEqual(disconnected);
	expect(await post("/api/rooms/salon/lights", { state: "on" })).toEqual(
		disconnected,
	);
	expect(await post("/api/bulbs/color/power", { state: "on" })).toEqual(
		disconnected,
	);
	expect(await post("/api/bulbs/color/color", { color: [1, 2, 3] })).toEqual(
		disconnected,
	);
	expect(await post("/api/lights/turn-off")).toEqual(disconnected);
	// Malformed stays malformed.
	expect(await post(LOCK, { a: 1 })).toEqual([422, "invalid"]);

	await fake.start();
	await connected();
	// A later command goes through, and alone.
	expect(await post("/api/bulbs/white/power", { state: "off" })).toEqual([202]);
	expect(fake.serviceCalls.map(({ service }) => service)).toEqual(["turn_off"]);
});

it("F10: 503 while the home is being loaded again", async () => {
	const { post, home } = await start();
	fake.onCommand = (type) => type !== "get_states";
	await fake.stop();
	await vi.waitFor(() => expect(home.isConnected()).toBe(false));
	await fake.start();
	await vi.waitFor(() =>
		expect(fake.received.filter((type) => type === "get_states")).toHaveLength(
			2,
		),
	);
	expect(await post(LOCK)).toEqual([503, "disconnected"]);
	expect(fake.serviceCalls).toEqual([]);
});

it("F10: rooms that wait during a cut are never sent", async () => {
	fake.onService = () => {};
	const { post, home, connected } = await start();
	const first = post("/api/rooms/salon/lights", { state: "on" });
	const second = post("/api/rooms/bureau/lights", { state: "off" });
	await vi.waitFor(() => expect(fake.serviceCalls).toHaveLength(1));
	await fake.stop();
	expect(await first).toEqual([504, "unconfirmed"]);
	expect(await second).toEqual([503, "disconnected"]);
	expect(home.isConnected()).toBe(false);
	fake.onService = (_, accept) => accept();
	await fake.start();
	await connected();
	expect(await post(LOCK)).toEqual([202]);
	expect(fake.serviceCalls.map(({ domain }) => domain)).toEqual([
		"script",
		"lock",
	]);
});

it("F10: drops a silent connection, with the command on its way", async () => {
	const { post, home, connected } = await start({ commandTimeoutMs: 50 });
	fake.freeze();
	expect(await post(LOCK)).toEqual([504, "unconfirmed"]);
	await vi.waitFor(() => expect(home.isConnected()).toBe(false));
	fake.thaw();
	// A mere close would leave the system free to deliver it later.
	await vi.waitFor(() => expect(fake.resets).toBe(1));
	await connected();
	expect(await post("/api/bulbs/white/power", { state: "off" })).toEqual([202]);
	const locks = fake.serviceCalls.filter(({ domain }) => domain === "lock");
	expect(locks.length).toBeLessThanOrEqual(1);
});

it("C2: room scripts wait for each other, and nothing else does", async () => {
	let finish = () => {};
	fake.onService = ({ domain }, accept) => {
		if (domain === "script") finish = accept;
		else accept();
	};
	const { post } = await start();
	const salon = post("/api/rooms/salon/lights", { state: "on" });
	const bureau = post("/api/rooms/bureau/lights", { state: "on" });
	await vi.waitFor(() => expect(fake.serviceCalls).toHaveLength(1));
	expect(await post(LOCK)).toEqual([202]);
	expect(await post("/api/bulbs/white/power", { state: "off" })).toEqual([202]);
	expect(fake.serviceCalls.map(({ domain }) => domain)).toEqual([
		"script",
		"lock",
		"light",
	]);
	finish();
	expect(await salon).toEqual([202]);
	await vi.waitFor(() => expect(fake.serviceCalls).toHaveLength(4));
	finish();
	expect(await bureau).toEqual([202]);
	expect(fake.serviceCalls.at(-1)).toEqual(roomScript("bureau", "on"));
});

it("turns everything off, starting with lit rooms", async () => {
	const { post } = await start();
	expect(await post("/api/lights/turn-off")).toEqual([202]);
	// The room without bulbs is left out.
	expect(fake.serviceCalls).toEqual([
		roomScript("bureau", "off"),
		roomScript("salon", "off"),
		roomScript("cave", "off"),
	]);
});

it("tells which rooms may not be off", async () => {
	fake.onService = (call, accept, refuse) => {
		if (call.service_data?.area === "salon") refuse("not_found", "No script");
		else accept();
	};
	const { post } = await start();
	expect(await post("/api/lights/turn-off")).toEqual([
		504,
		"unconfirmed",
		[{ roomId: "salon", error: "refused" }],
	]);
	fake.onService = (_, __, refuse) => refuse("not_found", "No script");
	expect(await post("/api/lights/turn-off")).toMatchObject([
		502,
		"refused",
		{ length: 3 },
	]);
});

it("tells rooms that were given up from the one that did not answer", async () => {
	fake.onService = () => {};
	const { post } = await start({ commandTimeoutMs: 60, scriptWaitMs: 30 });
	expect(await post("/api/lights/turn-off")).toEqual([
		504,
		"unconfirmed",
		[
			{ roomId: "bureau", error: "unconfirmed" },
			{ roomId: "salon", error: "busy" },
			{ roomId: "cave", error: "busy" },
		],
	]);
	expect(fake.serviceCalls).toHaveLength(1);
});

it.each([
	["no type at all", {}, 403],
	["plain text", { "Content-Type": "text/plain" }, 403],
	["a form", { "Content-Type": "application/x-www-form-urlencoded" }, 403],
	["an unknown type", { "Content-Type": "application/octet-stream" }, 422],
	[
		"a type that only mentions JSON",
		{ "Content-Type": "application/jsonp" },
		422,
	],
])(
	"C1: refuses a request from another site with %s",
	async (_, type, status) => {
		const { app } = await start();
		for (const origin of [
			"https://evil.example",
			// Another service of the same machine is another site.
			`https://${HOST}:8443`,
			"null",
		]) {
			for (const body of ["{}", undefined]) {
				const response = await app.request(LOCK, {
					method: "POST",
					headers: {
						...(type as Record<string, string>),
						Host: HOST,
						Origin: origin,
						"Sec-Fetch-Site": "cross-site",
					},
					body: body && new TextEncoder().encode(body),
				});
				expect(response.status).toBe(status);
			}
		}
		expect(fake.serviceCalls).toEqual([]);
	},
);

it("C1: does not let another site ask for permission", async () => {
	const { app } = await start();
	const response = await app.request(LOCK, {
		method: "OPTIONS",
		headers: {
			Host: HOST,
			Origin: "https://evil.example",
			"Access-Control-Request-Method": "POST",
			"Access-Control-Request-Headers": "content-type",
		},
	});
	expect(response.ok).toBe(false);
	expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
});

it.each([
	["behind a proxy that ends TLS", `https://${HOST}`, "same-origin"],
	// A browser does not send Sec-Fetch-Site to a plain HTTP address.
	["on the local network", `http://${HOST}`, undefined],
	["from an old browser", `https://${HOST}`, undefined],
])("C1: accepts its own page %s", async (_, origin, site) => {
	const { app } = await start();
	const headers = {
		Host: HOST,
		Origin: origin,
		...(site && { "Sec-Fetch-Site": site }),
	};
	const json = { ...headers, "Content-Type": "application/json" };
	const locked = await app.request(LOCK, {
		method: "POST",
		headers: json,
		body: "{}",
	});
	expect(locked.status).toBe(202);
	// Same site, but still not JSON.
	const text = await app.request(LOCK, {
		method: "POST",
		headers: { ...headers, "Content-Type": "text/plain" },
		body: "{}",
	});
	expect(text.status).toBe(422);
	expect(fake.serviceCalls).toHaveLength(1);
});

it("F9: no request to any route can open the door", async () => {
	const { app } = await start();
	const words = ["unlock", "open", "unlocked", "lock.unlock", "lock.open"];
	const bodies = [
		{},
		{ state: "on" },
		{ state: "off" },
		{ brightnessPercent: 50 },
		...words.flatMap((word) => [
			{ state: word },
			{ action: word },
			{ service: word, domain: "lock", entity_id: "lock.porte" },
			{ state: "on", service: word, target: { entity_id: "lock.porte" } },
			{ brightnessPercent: 50, service: word, entity: "lock.porte" },
			word,
			[word],
		]),
	].map((body) => JSON.stringify(body));
	const ids = ["door", "lock.porte", "salon", "color", "unlock", "open"];
	const routes = new Set(
		app.routes.map(({ path }) => path.replace("*", "anything")),
	);
	expect(routes).toContain("/api/doors/:id/lock");

	const paths = [...routes].flatMap((route) =>
		(route.includes(":id") ? ids : [""]).flatMap((id) => {
			const path = route.replace(":id", id);
			return [
				path,
				...words.flatMap((word) => [
					`${path}/${word}`,
					`${path}?service=${word}&state=${word}&action=${word}`,
					path.replace(/[^/]*$/, word),
				]),
			];
		}),
	);
	const attack = async (method: string, path: string, body?: string) => {
		const response = await app.request(path, {
			method,
			headers: { Host: HOST, "Content-Type": "application/json" },
			body,
		});
		await response.body?.cancel();
	};
	for (const path of new Set(paths)) {
		await attack("GET", path);
		for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
			for (const body of bodies) await attack(method, path, body);
		}
	}

	const services = new Set(
		fake.serviceCalls.map(({ domain, service }) => `${domain}.${service}`),
	);
	// Each route was reached, and did only what it is for.
	expect(services).toEqual(
		new Set([
			"script.synchronized_lights_toggle",
			"script.light_set_color",
			"light.turn_on",
			"light.turn_off",
			"lock.lock",
		]),
	);
	expect(JSON.stringify(fake.serviceCalls)).not.toMatch(/unlock|open/);
	for (const { domain, target, service_data } of fake.serviceCalls) {
		const isAboutLock = JSON.stringify([target, service_data]).includes(
			"lock.",
		);
		expect(isAboutLock).toBe(domain === "lock");
	}
}, 30_000);
