import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHomeState } from "../../../server/home/home-state.ts";
import {
	type HomeAssistant,
	startHomeAssistant,
} from "../../../server/home-assistant/client.ts";
import {
	defaultTimings,
	type Timings,
} from "../../../server/home-assistant/timings.ts";
import { FakeHomeAssistant, state, TOKEN } from "./fake-home-assistant.ts";

const AREAS = "config/area_registry/list";
const ENTITIES = "config/entity_registry/list";

const timings: Timings = {
	...defaultTimings,
	connectTimeoutMs: 100,
	answerTimeoutMs: 2_000,
	retryMinMs: 5,
	retryMaxMs: 20,
	refusedTokenRetryMaxMs: 20,
	// Long enough to stay out of the way, except where a test shortens it.
	pingIntervalMs: 60_000,
	pingTimeoutMs: 50,
	coalesceMs: 5,
};

let fake: FakeHomeAssistant;
let running: HomeAssistant[];

beforeEach(async () => {
	fake = new FakeHomeAssistant();
	running = [];
	await fake.start();
});

afterEach(async () => {
	await Promise.all(running.map((client) => client.stop()));
	await fake.stop();
});

function connect(overrides: Partial<Timings> = {}) {
	const home = createHomeState();
	const log = { info: vi.fn(), error: vi.fn() };
	const client = startHomeAssistant({
		url: fake.url,
		token: TOKEN,
		home,
		log,
		timings: { ...timings, ...overrides },
	});
	running.push(client);
	const loads = () =>
		log.info.mock.calls.filter(([text]) => text === "Home Assistant loaded");
	return {
		home,
		log,
		client,
		loads,
		loaded: (times = 1) =>
			vi.waitFor(() => expect(loads()).toHaveLength(times)),
	};
}

const everything = (home: ReturnType<typeof createHomeState>) => ({
	rooms: home.rooms(),
	devices: home.devices(),
	entities: home.entities(),
	states: home.entities().map(({ id }) => home.state(id)),
	inputs: home.inputs(),
});

const count = (type: string) =>
	fake.received.filter((item) => item === type).length;

it("loads the home, and logs the counts once", async () => {
	const { home, loaded, loads, log } = connect();
	expect(home.counts()).toEqual({ rooms: null, devices: null, entities: null });
	await loaded();
	expect(home.isConnected()).toBe(true);
	expect(loads()).toEqual([
		["Home Assistant loaded", { rooms: 2, devices: 3, entities: 2, inputs: 1 }],
	]);
	expect(home.rooms()[0]).toEqual({
		id: "salon",
		name: "Salon",
		temperatureEntityId: "sensor.t",
		humidityEntityId: null,
	});
	expect(home.devices()).toMatchObject([
		{ id: "d1", name: "Ma lampe", areaId: "salon", isDisabled: false },
		{ id: "d2", isDisabled: true, isVirtual: false },
		{ id: "d3", name: "unknown", isVirtual: true, manufacturer: "Météo" },
	]);
	expect(home.state("light.lampe")?.attributes).toEqual({ brightness: 100 });
	expect(log.error).not.toHaveBeenCalled();
	expect(new Set(fake.received)).toEqual(
		new Set([
			"auth",
			"subscribe_events",
			AREAS,
			"config/device_registry/list",
			ENTITIES,
			"get_states",
		]),
	);
});

it("is connected once everything is loaded, at each connection", async () => {
	const { home, loaded } = connect();
	await loaded();
	await fake.stop();
	await vi.waitFor(() => expect(home.isConnected()).toBe(false));

	let answerLate = () => {};
	fake.onCommand = (type, answer) => {
		if (type !== "get_states") return true;
		answerLate = () => answer(fake.home.states);
		return false;
	};
	fake.home.states = [state("light.lampe", "off")];
	await fake.start();
	await vi.waitFor(() => expect(count("get_states")).toBe(2));
	const received = vi.fn();
	home.subscribe(received);
	// The old state is still there, and must not be taken for the current one.
	expect(home.state("light.lampe")?.value).toBe("on");
	expect(home.isConnected()).toBe(false);
	answerLate();
	await loaded(2);
	expect(home.isConnected()).toBe(true);
	expect(received).toHaveBeenLastCalledWith({
		type: "home-assistant.status",
		connected: true,
	});
});

it("never shows the old state when a newer change came first", async () => {
	fake.home.devices = [
		{ id: "d1", name: "Lampe", manufacturer: "Philips", area_id: "salon" },
	];
	const { home, loaded } = connect();
	await loaded();
	const values: unknown[] = [];
	home.subscribe((change) => {
		if (change.type !== "device.updated") return;
		if (change.device.type !== "light_bulb") return;
		values.push(change.device.light.isOn);
	});
	fake.onCommand = (type, answer) => {
		if (type !== "get_states") return true;
		const stale = fake.home.states;
		fake.change("light.lampe", "off");
		answer(stale);
		return false;
	};
	await fake.stop();
	await fake.start();
	await loaded(2);
	expect(values).toEqual([false]);
});

it("follows state changes, input helpers and removals", async () => {
	const { home, loaded } = connect();
	await loaded();
	fake.change("light.lampe", "off");
	fake.change("input_boolean.vacances", "on");
	fake.emit(["state_changed", { entity_id: "sensor.t", new_state: null }]);
	await vi.waitFor(() => expect(home.state("sensor.t")).toBeNull());
	expect(home.state("light.lampe")?.value).toBe("off");
	expect(home.inputs()).toMatchObject([{ value: "on" }]);
});

it("prefers a change received while states are loading", async () => {
	fake.onCommand = (type, answer) => {
		if (type !== "get_states") return true;
		const stale = fake.home.states;
		fake.change("light.lampe", "off");
		fake.emit(["state_changed", { entity_id: "sensor.t", new_state: null }]);
		answer(stale);
		// Right behind the answer, before the client has used it.
		fake.change("input_boolean.vacances", "on");
		return false;
	};
	const { home, loaded } = connect();
	await loaded();
	expect(home.state("light.lampe")?.value).toBe("off");
	expect(home.state("sensor.t")).toBeNull();
	await vi.waitFor(() => expect(home.inputs()[0]?.value).toBe("on"));
});

it("keeps a state that arrives before its entity", async () => {
	const { home, loaded } = connect();
	await loaded();
	fake.change("sensor.new", "1");
	fake.home.entities.push({ entity_id: "sensor.new", device_id: "d1" });
	fake.emit(["entity_registry_updated"]);
	await vi.waitFor(() => expect(home.state("sensor.new")?.value).toBe("1"));
});

it("never loses a registry update received during a load", async () => {
	const { home, loaded } = connect();
	await loaded();
	let isFirst = true;
	fake.onCommand = (type, answer) => {
		if (type !== AREAS || !isFirst) return true;
		isFirst = false;
		// The answer is already out of date when it leaves.
		const stale = [...fake.home.areas];
		fake.home.areas.push({ area_id: "cave", name: "Cave" });
		fake.emit(["area_registry_updated"]);
		answer(stale);
		return false;
	};
	fake.emit(["area_registry_updated"]);
	await vi.waitFor(() => expect(home.rooms()).toHaveLength(3));
});

it("serves a burst of registry updates with one load", async () => {
	const { home, loaded } = connect({ coalesceMs: 30 });
	await loaded();
	const before = count(ENTITIES);
	fake.home.entities = fake.home.entities.slice(0, 1);
	fake.emit(
		...Array.from({ length: 50 }, (): [string] => ["entity_registry_updated"]),
	);
	await vi.waitFor(() => expect(home.entities()).toHaveLength(1));
	expect(count(ENTITIES)).toBe(before + 1);
});

it("recovers by itself after a restart, with what changed meanwhile", async () => {
	const { home, loaded, log } = connect();
	await loaded();
	await fake.stop();
	await vi.waitFor(() => expect(home.isConnected()).toBe(false));
	// The last known state stays available.
	expect(home.state("light.lampe")?.value).toBe("on");

	fake.home.states = [state("light.lampe", "off")];
	fake.home.areas.pop();
	await fake.start();
	await loaded(2);
	expect(home.isConnected()).toBe(true);
	expect(home.state("light.lampe")?.value).toBe("off");
	expect(home.state("sensor.t")).toBeNull();
	expect(home.rooms()).toHaveLength(1);

	// Still followed after the reconnection, over a single connection.
	fake.change("light.lampe", "on");
	await vi.waitFor(() => expect(home.state("light.lampe")?.value).toBe("on"));
	expect(fake.connections).toBe(2);
	const messages = log.error.mock.calls.map(([, error]) => error);
	expect(messages.length).toBeLessThanOrEqual(2);
});

it("F2: finds the same home again without any database", async () => {
	const first = connect();
	await first.loaded();
	await first.client.stop();
	const second = connect();
	await second.loaded();
	expect(everything(second.home)).toEqual(everything(first.home));
});

it("waits for a Home Assistant that is down at startup", async () => {
	await fake.stop();
	const { home, loaded, log } = connect();
	await vi.waitFor(() => expect(log.error).toHaveBeenCalled());
	// Long enough for several attempts.
	await new Promise((resolve) => setTimeout(resolve, 80));
	expect(log.error).toHaveBeenCalledOnce();
	expect(home.isConnected()).toBe(false);
	await fake.start();
	await loaded();
});

it.each([
	["ws", "ECONNREFUSED"],
	// A certificate problem is told the same way, with its own code.
	["wss", "ERR_SSL_|EPROTO"],
])("says why a %s connection fails", async (scheme, code) => {
	if (scheme === "ws") await fake.stop();
	const error = vi.fn();
	running.push(
		startHomeAssistant({
			url: fake.url.replace("ws:", `${scheme}:`),
			token: TOKEN,
			home: createHomeState(),
			log: { info: vi.fn(), error },
			timings,
		}),
	);
	await vi.waitFor(() => expect(error).toHaveBeenCalled());
	expect(error.mock.calls[0]?.[1]).toMatch(new RegExp(code));
	expect(error.mock.calls[0]?.[1]).not.toContain(fake.address);
});

it("insists when the token is refused for a while", async () => {
	const { home, loaded, log } = connect();
	await loaded();
	fake.token = "not-ready-yet";
	await fake.stop();
	await fake.start();
	const attempts = fake.connections;
	await vi.waitFor(() =>
		expect(fake.connections).toBeGreaterThan(attempts + 2),
	);
	expect(home.isConnected()).toBe(false);
	fake.token = TOKEN;
	await loaded(2);
	const output = JSON.stringify(log.error.mock.calls);
	expect(output.match(/refused the token/g)).toHaveLength(1);
	expect(output).not.toContain(TOKEN);
});

it("gives up on a connection that no longer answers", async () => {
	const { home, loaded } = connect({ pingIntervalMs: 20 });
	await loaded();
	fake.isSilent = true;
	await vi.waitFor(() => expect(home.isConnected()).toBe(false));
	fake.isSilent = false;
	await loaded(2);
});

it("gives up on a server that never finishes the authentication", async () => {
	fake.isSilent = true;
	const { loaded, log } = connect({ connectTimeoutMs: 30 });
	await vi.waitFor(() => expect(log.error).toHaveBeenCalled());
	fake.isSilent = false;
	await loaded();
});

it("reconnects after an unreadable message", async () => {
	const silence = vi.spyOn(console, "error").mockImplementation(() => {});
	const { loaded } = connect();
	await loaded();
	fake.sendRaw("{");
	await loaded(2);
	expect(fake.connections).toBe(2);
	silence.mockRestore();
});

it("skips malformed items and keeps the others", async () => {
	fake.home.areas.push({ name: "No id" }, null);
	fake.home.devices.push("device");
	fake.home.entities.push({ entity_id: 12 });
	fake.home.states.push({ state: "on" });
	const { home, loaded, log } = connect();
	await loaded();
	expect(home.counts()).toEqual({ rooms: 2, devices: 3, entities: 2 });
	expect(log.error).toHaveBeenCalledTimes(4);

	fake.change("light.lampe", { not: "a text" });
	fake.change("light.lampe", { not: "a text" });
	fake.change("sensor.t", "20");
	await vi.waitFor(() => expect(home.state("sensor.t")?.value).toBe("20"));
	expect(home.state("light.lampe")?.value).toBe("on");
	expect(log.error).toHaveBeenCalledTimes(5);
});

it("retries a list that fails, without holding back the others", async () => {
	let failures = 3;
	fake.onCommand = (type, answer) => {
		if (type !== AREAS || failures === 0) return true;
		failures -= 1;
		answer("not a list");
		return false;
	};
	const { home, loaded, log } = connect({ retryMinMs: 20 });
	await vi.waitFor(() => expect(home.counts().entities).toBe(2));
	expect(home.counts().rooms).toBeNull();
	await loaded();
	expect(home.rooms()).toHaveLength(2);
	expect(log.error).toHaveBeenCalledOnce();
});

it("ignores an answer that outlives its connection", async () => {
	let answerLate = () => {};
	const { home, loaded } = connect({ pingIntervalMs: 20 });
	await loaded();
	fake.onCommand = (type, answer) => {
		if (type !== AREAS) return true;
		answerLate = () => answer([]);
		return false;
	};
	fake.emit(["area_registry_updated"]);
	await vi.waitFor(() => expect(count(AREAS)).toBe(2));
	fake.isSilent = true;
	await vi.waitFor(() => expect(home.isConnected()).toBe(false));
	fake.onCommand = () => true;
	fake.isSilent = false;
	// The half-open socket comes back to life with an old answer.
	answerLate();
	await loaded(2);
	expect(home.rooms()).toHaveLength(2);
});

it.each(["connected", "unreachable", "silent", "refused"])(
	"stops at once and for good when %s",
	async (situation) => {
		if (situation === "unreachable") await fake.stop();
		if (situation === "silent") fake.isSilent = true;
		if (situation === "refused") fake.token = "other";
		const slow = { retryMinMs: 60_000, retryMaxMs: 60_000 };
		const { client, home, loaded, log } = connect({
			...slow,
			refusedTokenRetryMaxMs: 60_000,
			connectTimeoutMs: 60_000,
		});
		if (situation === "connected") await loaded();
		else if (situation === "silent") {
			await vi.waitFor(() => expect(fake.received).toContain("auth"));
		} else await vi.waitFor(() => expect(log.error).toHaveBeenCalled());

		const startedAt = performance.now();
		await client.stop();
		expect(performance.now() - startedAt).toBeLessThan(500);
		expect(home.isConnected()).toBe(false);
		const { connections } = fake;
		await new Promise((resolve) => setTimeout(resolve, 30));
		expect(fake.connections).toBe(connections);
	},
);
