import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { networkState } from "#shared/network.ts";
import {
	type Network,
	type NetworkOptions,
	startNetwork,
} from "../../../server/unifi/network.ts";
import { createUnifiClient } from "../../../server/unifi/unifi-client.ts";
import { API_KEY, FakeUnifi } from "./fake-unifi.ts";

const fast = { pollMs: 5, retryMinMs: 5, retryMaxMs: 20 };
const settle = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

let fake: FakeUnifi;
let networks: Network[];
const log = { info: vi.fn(), error: vi.fn() };

beforeEach(async () => {
	networks = [];
	log.info.mockClear();
	log.error.mockClear();
	fake = new FakeUnifi();
	await fake.start();
});

afterEach(() => {
	for (const network of networks) network.stop();
	fake.stop();
});

function start(options: Partial<NetworkOptions> = {}) {
	const { readRate } = createUnifiClient({ url: fake.url, apiKey: API_KEY });
	const network = startNetwork({ readRate, log, timings: fast, ...options });
	networks.push(network);
	const listener = vi.fn();
	network.subscribe(listener);
	return { network, listener };
}

it("tells every measure, with the averages, one request at a time", async () => {
	const { network, listener } = start();
	expect(network.state()).toEqual({ isConfigured: true, rate: null });
	await vi.waitFor(() => expect(listener.mock.calls.length).toBeGreaterThan(2));
	expect(listener).toHaveBeenCalledWith({
		type: "network.updated",
		network: {
			isConfigured: true,
			rate: {
				download: 8_000_000,
				upload: 800_000,
				averageDownload: 8_000_000,
				averageUpload: 800_000,
				coveredMs: expect.any(Number),
				ageMs: 0,
			},
		},
	});
	networkState.parse(network.state());
	expect(fake.atOnce).toBe(1);
	expect(log.error).not.toHaveBeenCalled();
});

it("keeps the last rate during a failure, says it once, then resumes", async () => {
	let time = 0;
	const { network, listener } = start({ elapsed: () => time });
	await vi.waitFor(() => expect(listener).toHaveBeenCalled());
	fake.intercept = (_, response) => {
		response.writeHead(500).end();
		return true;
	};
	await vi.waitFor(() => expect(log.error).toHaveBeenCalled());
	const told = listener.mock.calls.length;
	time = 90_000;
	fake.requests = [];
	await vi.waitFor(() => expect(fake.requests.length).toBeGreaterThan(3));
	expect(listener).toHaveBeenCalledTimes(told);
	expect(network.state().rate).toMatchObject({
		download: 8_000_000,
		ageMs: 90_000,
	});
	expect(log.error).toHaveBeenCalledExactlyOnceWith(
		"Network rate not read, retrying",
		"UniFi answered 500",
	);

	fake.intercept = () => false;
	await vi.waitFor(() =>
		expect(network.state().rate).toMatchObject({ coveredMs: 0, ageMs: 0 }),
	);
	expect(log.info).toHaveBeenCalledExactlyOnceWith("Network rate read again");
});

it("waits longer and longer, up to a maximum", async () => {
	const readRate = vi.fn().mockRejectedValue(new Error("down"));
	start({ readRate, timings: { pollMs: 1, retryMinMs: 20, retryMaxMs: 200 } });
	await settle(320);
	// After 0, 20, 60, 140 and 300 ms.
	expect(readRate.mock.calls.length).toBeGreaterThanOrEqual(3);
	expect(readRate.mock.calls.length).toBeLessThanOrEqual(5);
	expect(log.error).toHaveBeenCalledOnce();
});

it("asks nothing when UniFi is not configured", async () => {
	const { network, listener } = start({ readRate: null });
	await settle();
	expect(network.state()).toEqual({ isConfigured: false, rate: null });
	expect(listener).not.toHaveBeenCalled();
	expect(fake.requests).toEqual([]);
	expect(log.error).not.toHaveBeenCalled();
});

it("stops in the middle of a request", async () => {
	let hasClosed = false;
	fake.intercept = (_, response) => {
		response.on("close", () => {
			hasClosed = true;
		});
		return true;
	};
	const { network } = start();
	await vi.waitFor(() => expect(fake.requests).toHaveLength(1));
	network.stop();
	await vi.waitFor(() => expect(hasClosed).toBe(true), 500);
	await settle();
	expect(fake.requests).toHaveLength(1);
	expect(log.error).not.toHaveBeenCalled();
});
