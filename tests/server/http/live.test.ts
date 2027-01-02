import { once } from "node:events";
import { connect } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NetworkChange, SunChange } from "#shared/live-messages.ts";
import { createApp } from "../../../server/http/app.ts";
import type { LiveOptions } from "../../../server/http/live.ts";
import {
	type RunningServer,
	startServer,
} from "../../../server/http/server.ts";
import { createHome, hueDevice, stateOf } from "../home/create-home.ts";
import { noJournal } from "../journal/no-journal.ts";
import { noSun } from "../sun/no-sun.ts";
import { noNetwork, noWifiQrCode } from "../unifi/no-network.ts";
import { LiveReader } from "./live-reader.ts";

let home: ReturnType<typeof createHome>;
let stopping: AbortController;
let server: RunningServer | undefined;
let readers: LiveReader[];
const onError = vi.fn();
const headers = { Host: "localhost" };

/** Follows how many streams still listen to the home. */
function countListeners() {
	const active = new Set<object>();
	return {
		home: {
			snapshot: home.snapshot,
			subscribe: (listener: Parameters<typeof home.subscribe>[0]) => {
				const stop = home.subscribe(listener);
				active.add(listener);
				return () => {
					active.delete(listener);
					stop();
				};
			},
		},
		count: () => active.size,
	};
}

beforeEach(() => {
	home = createHome();
	stopping = new AbortController();
	readers = [];
	onError.mockClear();
});

afterEach(async () => {
	for (const reader of readers) reader.close();
	stopping.abort();
	await server?.stop();
	server = undefined;
});

function createLiveApp(overrides: Partial<LiveOptions> = {}) {
	return createApp({
		version: "build-1",
		webRoot: import.meta.dirname,
		checkDatabase: () => {},
		homeAssistantHealth: () => ({
			connected: true,
			rooms: null,
			devices: null,
			entities: null,
		}),
		commands: { home, send: async () => "accepted" },
		journal: { home, journal: noJournal },
		wifiQrCode: noWifiQrCode,
		live: {
			home,
			sun: noSun,
			network: noNetwork,
			journal: noJournal,
			stopping: stopping.signal,
			...overrides,
		},
		onError,
		hosts: { allowed: [], onRefused: () => {} },
	});
}

async function listen(overrides?: Partial<LiveOptions>) {
	server = await startServer(createLiveApp(overrides), 0);
	return server.port;
}

async function open(port: number): Promise<LiveReader> {
	const reader = await LiveReader.open(`http://127.0.0.1:${port}/api/live`);
	readers.push(reader);
	return reader;
}

it("sends a full snapshot, then changes, in order and without a gap", async () => {
	const response = await createLiveApp().request("/api/live", { headers });
	// Before anything is read: the changes must wait behind the snapshot.
	home.setState(stateOf("light.b", "on"));
	home.setDevices([hueDevice("b")]);
	home.setConnected(false);
	const reader = new LiveReader(response);
	await vi.waitFor(() => expect(reader.messages).toHaveLength(4));
	expect(reader.messages).toMatchObject([
		{
			type: "snapshot",
			buildId: "build-1",
			home: {
				connected: true,
				rooms: [{ id: "salon", name: "Salon" }],
				devices: [
					{ id: "a", light: { isOn: true } },
					{ id: "b", light: { isOn: false } },
				],
			},
		},
		{ type: "device.updated", device: { id: "b", light: { isOn: true } } },
		{ type: "device.removed", deviceId: "a" },
		{ type: "home-assistant.status", connected: false },
	]);
	stopping.abort();
});

it("crosses proxies, and proves it is alive", async () => {
	const reader = await open(await listen({ heartbeatMs: 10 }));
	const { headers } = reader.response;
	expect(headers.get("Content-Type")).toContain("text/event-stream");
	expect(headers.get("Cache-Control")).toBe("no-store, no-transform");
	expect(headers.get("X-Accel-Buffering")).toBe("no");
	await vi.waitFor(() => expect(reader.heartbeats).toBeGreaterThan(1));
});

it("tells two screens about the same change, and forgets one that leaves", async () => {
	const { home: counted, count } = countListeners();
	const port = await listen({ home: counted });
	const [first, second] = [await open(port), await open(port)];
	home.setState(stateOf("light.b", "on"));
	await vi.waitFor(() => {
		expect(first.messages).toHaveLength(2);
		expect(second.messages).toEqual(first.messages);
	});
	first.close();
	await vi.waitFor(() => expect(count()).toBe(1));
	home.setState(stateOf("light.b", "off"));
	await vi.waitFor(() => expect(second.messages).toHaveLength(3));
});

it("F4: a screen that comes back starts from the current state", async () => {
	const port = await listen();
	const before = await open(port);
	await vi.waitFor(() => expect(before.messages).toHaveLength(1));
	before.close();
	home.setState(stateOf("light.b", "on"));
	home.setDevices([hueDevice("b")]);
	const after = await open(port);
	await vi.waitFor(() => expect(after.messages).toHaveLength(1));
	expect(after.messages).toMatchObject([
		{
			type: "snapshot",
			home: { devices: [{ id: "b", light: { isOn: true } }] },
		},
	]);
});

it("cuts a screen that no longer reads, and only that one", async () => {
	const { home: counted, count } = countListeners();
	const port = await listen({ home: counted, maxPendingBytes: 50_000 });
	const healthy = await open(port);
	const frozen = connect(port, "127.0.0.1");
	frozen.on("error", () => {});
	frozen.write("GET /api/live HTTP/1.1\r\nHost: okaeri\r\n\r\n");
	await once(frozen, "readable");
	expect(count()).toBe(2);

	// System buffers fill up first, so this takes some megabytes.
	const closed = once(frozen, "close");
	let sent = 0;
	while (count() === 2 && sent < 2_000) {
		const name = `${sent}`.padEnd(20_000, "x");
		home.setDevices([hueDevice("a", { name }), hueDevice("b")]);
		sent += 1;
		await vi.waitFor(() => expect(healthy.messages).toHaveLength(sent + 1), {
			interval: 1,
		});
	}
	expect(count()).toBe(1);
	expect(healthy.hasEnded).toBe(false);
	expect(onError).toHaveBeenCalledOnce();
	frozen.resume();
	await closed;
}, 15_000);

it("F13: open streams do not delay the stop", async () => {
	const { home: counted, count } = countListeners();
	const port = await listen({ home: counted });
	const reader = await open(port);
	const startedAt = performance.now();
	stopping.abort();
	await server?.stop();
	server = undefined;
	expect(performance.now() - startedAt).toBeLessThan(500);
	await vi.waitFor(() => expect(reader.hasEnded).toBe(true));
	expect(count()).toBe(0);
	expect(onError).not.toHaveBeenCalled();
});

it("opens nothing for a HEAD request, nor while stopping", async () => {
	const { home: counted, count } = countListeners();
	const app = createLiveApp({ home: counted });
	const head = await app.request("/api/live", { method: "HEAD", headers });
	expect(head.status).toBe(200);
	stopping.abort();
	expect((await app.request("/api/live", { headers })).status).toBe(503);
	expect(count()).toBe(0);
});

it("sends the sun with the snapshot, then each time it changes", async () => {
	const day = {
		sunrise: { at: "2027-01-15T07:30:00.000Z", azimuth: 120.5 },
		sunset: null,
		solarNoon: null,
		solarMidnight: null,
	};
	const phases = [{ date: "2027-01-15", ...day }];
	const listeners = new Set<(change: SunChange) => void>();
	const reader = await open(
		await listen({
			sun: {
				phases: () => phases,
				subscribe: (listener) => {
					listeners.add(listener);
					return () => listeners.delete(listener);
				},
			},
		}),
	);
	await vi.waitFor(() => expect(reader.messages).toHaveLength(1));
	expect(reader.messages[0]).toMatchObject({ type: "snapshot", sun: phases });
	const change: SunChange = {
		type: "sun.updated",
		phases: [...phases, { date: "2027-01-16", ...day }],
	};
	for (const listener of listeners) listener(change);
	await vi.waitFor(() => expect(reader.messages[1]).toEqual(change));
	reader.close();
	await vi.waitFor(() => expect(listeners.size).toBe(0));
});

describe("the network", () => {
	const network = {
		isConfigured: true,
		rate: {
			download: 8_000,
			upload: 800,
			averageDownload: 4_000,
			averageUpload: 400,
			coveredMs: 2_000,
			ageMs: 1_500,
		},
	};
	const change: NetworkChange = {
		type: "network.updated",
		network: { ...network, rate: { ...network.rate, ageMs: 0 } },
	};

	function follow() {
		const listeners = new Set<(change: NetworkChange) => void>();
		return {
			network: {
				state: () => network,
				subscribe: (listener: (change: NetworkChange) => void) => {
					listeners.add(listener);
					return () => listeners.delete(listener);
				},
			},
			count: () => listeners.size,
			tell: () => {
				for (const listener of listeners) listener(change);
			},
		};
	}

	it("comes with the snapshot, then each time it is measured", async () => {
		const { tell, count, ...options } = follow();
		const reader = await open(await listen(options));
		await vi.waitFor(() => expect(reader.messages).toHaveLength(1));
		expect(reader.messages[0]).toMatchObject({ type: "snapshot", network });
		tell();
		await vi.waitFor(() => expect(reader.messages[1]).toEqual(change));
		reader.close();
		await vi.waitFor(() => expect(count()).toBe(0));
	});

	it("does not pile up for a frozen screen, which is cut", async () => {
		const { tell, count, ...options } = follow();
		const app = createLiveApp({ ...options, maxPendingBytes: 5_000 });
		// Nobody reads this answer.
		await app.request("/api/live", { headers });
		expect(count()).toBe(1);
		for (let index = 0; index < 50; index += 1) tell();
		expect(count()).toBe(0);
		expect(onError).toHaveBeenCalledOnce();
	});
});
