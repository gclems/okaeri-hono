import { once } from "node:events";
import type { ServerResponse } from "node:http";
import { get } from "node:https";
import { type AddressInfo, createServer } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createUnifiClient } from "../../../server/unifi/unifi-client.ts";
import { API_KEY, FakeUnifi } from "./fake-unifi.ts";

const rate = { download: 8_000_000, upload: 800_000 };
const other = { rxRateBps: 16, txRateBps: 8 };
const statistics = (device: string, site = "site-1") =>
	`/sites/${site}/devices/${device}/statistics/latest`;

let fake: FakeUnifi;
const { signal } = new AbortController();

beforeEach(async () => {
	fake = new FakeUnifi();
	await fake.start();
});

afterEach(() => fake.stop());

const connect = (options = {}) =>
	createUnifiClient({
		url: fake.url,
		apiKey: API_KEY,
		timeouts: { connectMs: 1_000, totalMs: 200 },
		...options,
	});

/** The message of a failure, which must hold nothing private. */
async function failureOf(action: Promise<unknown>): Promise<string> {
	const error = await action.then(
		() => new Error("Nothing failed"),
		(reason: unknown) => reason,
	);
	const text = error instanceof Error ? `${error.stack}` : String(error);
	expect(text).not.toMatch(/invented|inventé|127\.0\.0\.1|site-1/);
	return error instanceof Error ? error.message : text;
}

describe("the rate of the router", () => {
	it("is the one of the first device of the first site", async () => {
		fake.sites = ["site-1", "site-2"];
		fake.devices = ["router", "switch"];
		const { readRate } = connect();
		expect(await readRate(signal)).toEqual(rate);
		expect(await readRate(signal)).toEqual(rate);
		// The ids are remembered.
		expect(fake.requests).toEqual([
			"/sites",
			"/sites/site-1/devices",
			statistics("router"),
			statistics("router"),
		]);
	});

	it.each([
		["nothing", undefined],
		["an empty uplink", null],
		["only one rate", { rxRateBps: 12 }],
		["an impossible rate", { rxRateBps: 1e308, txRateBps: 1 }],
		["something unreadable", { rxRateBps: "fast", txRateBps: 1 }],
	])(
		"is the one of the next device when the first gives %s",
		async (_, uplink) => {
			fake.devices = ["switch", "router"];
			fake.uplinks.switch = uplink;
			const { readRate } = connect();
			expect(await readRate(signal)).toEqual(rate);
			expect(await readRate(signal)).toEqual(rate);
			expect(fake.requests.slice(2)).toEqual([
				statistics("switch"),
				statistics("router"),
				statistics("router"),
			]);
		},
	);

	it("moves on past a device that the console does not know", async () => {
		fake.devices = ["switch", "router"];
		fake.intercept = (path, response) => {
			if (path !== statistics("switch")) return false;
			response.writeHead(404).end();
			return true;
		};
		expect(await connect().readRate(signal)).toEqual(rate);
	});

	it("C8: is not 0 when no device gives it", async () => {
		fake.uplinks = {};
		const { readRate } = connect();
		expect(await failureOf(readRate(signal))).toBe(
			"No UniFi device gives its rate",
		);
		fake.uplinks.router = { rxRateBps: 0, txRateBps: 0 };
		expect(await readRate(signal)).toEqual({ download: 0, upload: 0 });
	});

	it("is found again when the ids have changed", async () => {
		const { readRate } = connect();
		await readRate(signal);
		fake.sites = ["site-2"];
		fake.devices = ["router-2"];
		fake.uplinks = { "router-2": other };
		expect(await readRate(signal)).toEqual({ download: 16, upload: 8 });
		fake.devices = ["router-3"];
		fake.uplinks = { "router-3": other };
		expect(await readRate(signal)).toEqual({ download: 16, upload: 8 });
		// Without any site, it does not search for ever.
		fake.requests = [];
		fake.sites = [];
		expect(await failureOf(readRate(signal))).toBe("UniFi has no site");
		expect(fake.requests).toEqual([
			statistics("router-3", "site-2"),
			"/sites/site-2/devices",
			"/sites",
		]);
	});

	it.each([
		["refuses", (r: ServerResponse) => r.writeHead(409).end()],
		["cannot be read", (r: ServerResponse) => r.end("{]")],
	])("moves on when only the remembered device %s", async (_, action) => {
		fake.devices = ["router", "switch"];
		fake.uplinks.switch = other;
		const { readRate } = connect();
		expect(await readRate(signal)).toEqual(rate);
		fake.intercept = (path, response) => {
			if (path !== statistics("router")) return false;
			action(response);
			return true;
		};
		expect(await readRate(signal)).toEqual({ download: 16, upload: 8 });
	});
});

describe("the certificate", () => {
	it("is accepted here, and still refused everywhere else", async () => {
		const { readRate } = connect();
		await readRate(signal);
		const refused = { code: "DEPTH_ZERO_SELF_SIGNED_CERT" };
		await expect(fetch(fake.url)).rejects.toMatchObject({ cause: refused });
		const [error] = await once(get(fake.url), "error").catch((e) => [e]);
		expect(error).toMatchObject(refused);
		expect(await readRate(signal)).toEqual(rate);
	});
});

it("also reads a console without https", async () => {
	const plain = new FakeUnifi({ isSecure: false });
	await plain.start();
	const { url } = plain;
	expect(url).toMatch(/^http:/);
	expect(await connect({ url }).readRate(signal)).toEqual(rate);
	plain.stop();
	expect(await failureOf(connect({ url }).readRate(signal))).toBe(
		"UniFi is unreachable (ECONNREFUSED)",
	);
});

describe("a failure", () => {
	const answer =
		(action: (response: ServerResponse) => void) =>
		(_: string, response: ServerResponse) => {
			action(response);
			return true;
		};

	it("names a refused key, and does not try another device", async () => {
		const { readRate } = connect({ apiKey: "another-invented-key" });
		expect(await failureOf(readRate(signal))).toBe("UniFi answered 401");
		expect(fake.requests).toHaveLength(1);
	});

	it.each([
		["nothing", () => {}],
		["a body that never ends", (r: ServerResponse) => void r.write("{")],
	])("gives up on %s", async (_, action) => {
		fake.intercept = answer(action);
		expect(await failureOf(connect().readRate(signal))).toBe(
			"UniFi is unreachable (TimeoutError)",
		);
	});

	it("gives up sooner on a connection that is never ready", async () => {
		// Accepts, and never answers the TLS handshake.
		const silent = createServer().listen(0, "127.0.0.1");
		await once(silent, "listening");
		const { port } = silent.address() as AddressInfo;
		const { readRate } = connect({
			url: `https://127.0.0.1:${port}`,
			timeouts: { connectMs: 50, totalMs: 60_000 },
		});
		expect(await failureOf(readRate(signal))).toBe(
			"UniFi is unreachable (TimeoutError)",
		);
		silent.close();
	});

	it("is not stuck after an answer that Node drops without a word", async () => {
		const { readRate } = connect();
		fake.intercept = answer((r) => {
			r.socket?.end(
				"HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: other\r\n\r\n",
			);
		});
		expect(await failureOf(readRate(signal))).toBe(
			"UniFi is unreachable (no answer)",
		);
		fake.intercept = () => false;
		expect(await readRate(signal)).toEqual(rate);
	});

	it("notices a cut answer, and a console that is off", async () => {
		fake.intercept = answer((r) => void r.write("{", () => r.destroy()));
		const { readRate } = connect();
		expect(await failureOf(readRate(signal))).toBe(
			"UniFi is unreachable (ECONNRESET)",
		);
		fake.stop();
		expect(await failureOf(readRate(signal))).toBe(
			"UniFi is unreachable (ECONNREFUSED)",
		);
	});

	it.each(["<html>invented", "[]", '{"data":[{"name":"invented"}]}'])(
		"does not repeat the unexpected answer %s",
		async (body) => {
			fake.intercept = answer((r) => r.end(body));
			expect(await failureOf(connect().readRate(signal))).toContain(
				"UniFi sent an unexpected answer",
			);
		},
	);

	it("does not follow a redirect, which would give the key away", async () => {
		const elsewhere = new FakeUnifi();
		await elsewhere.start();
		try {
			fake.intercept = answer((r) =>
				r.writeHead(302, { Location: `${elsewhere.url}/sites` }).end(),
			);
			expect(await failureOf(connect().readRate(signal))).toBe(
				"UniFi answered 302, a redirect that is not followed: check UNIFY_URL",
			);
			expect(elsewhere.requests).toEqual([]);
		} finally {
			elsewhere.stop();
		}
	});

	it("does not read a huge answer to its end", async () => {
		let hasClosed = false;
		fake.intercept = answer((response) => {
			response.on("close", () => {
				hasClosed = true;
			});
			response.write("x".repeat(2_000));
		});
		const { readRate } = connect({ maxBytes: 1_000 });
		expect(await failureOf(readRate(signal))).toBe(
			"UniFi sent too long an answer",
		);
		await expect.poll(() => hasClosed).toBe(true);
	});
});

describe("the access to the Wi-Fi", () => {
	it("is read from the first network, each time, one request at a time", async () => {
		const { readWifiAccess, readRate } = connect();
		const access = {
			name: "Réseau; inventé",
			passphrase: 'invented:"pass"',
			isHidden: false,
		};
		const [first, second] = await Promise.all([
			readWifiAccess(signal),
			readRate(signal),
		]);
		expect(first).toEqual(access);
		expect(second).toEqual(rate);
		expect(fake.atOnce).toBe(1);
		fake.requests = [];
		fake.broadcasts = [{ ...fake.broadcasts[0], id: "wifi-1", hideName: true }];
		expect(await readWifiAccess(signal)).toEqual({ ...access, isHidden: true });
		expect(fake.requests).toEqual(["/sites/site-1/wifi/broadcasts/wifi-1"]);
	});

	it("is found again when the network was created again", async () => {
		const { readWifiAccess } = connect();
		await readWifiAccess(signal);
		fake.broadcasts = [{ ...fake.broadcasts[0], id: "wifi-2" }];
		expect(await readWifiAccess(signal)).toMatchObject({ isHidden: false });
	});

	it.each([
		["nothing else", { type: "OPEN" }],
		["an old passphrase", { type: "OPEN", passphrase: "invented" }],
	])("has no passphrase for an open network with %s", async (_, open) => {
		fake.broadcasts = [
			{ id: "wifi-1", name: "Ouvert", securityConfiguration: open },
		];
		expect(await connect().readWifiAccess(signal)).toEqual({
			name: "Ouvert",
			passphrase: null,
			isHidden: false,
		});
	});

	it.each([
		["another security", { type: "WPA2_ENTERPRISE" }],
		["an empty passphrase", { type: "WPA2_PERSONAL", passphrase: "" }],
		["nothing about its security", null],
	])("fails with %s, rather than calling it open", async (_, security) => {
		fake.broadcasts = [
			{ id: "wifi-1", name: "inventé", securityConfiguration: security },
		];
		expect(await failureOf(connect().readWifiAccess(signal))).toBe(
			"The Wi-Fi network has no passphrase",
		);
	});

	it("fails without any network, and never quotes an unexpected one", async () => {
		const { readWifiAccess } = connect();
		const [network] = fake.broadcasts;
		fake.broadcasts = [];
		expect(await failureOf(readWifiAccess(signal))).toBe(
			"UniFi has no Wi-Fi network",
		);
		fake.broadcasts = [{ ...network, id: "wifi-1", name: ["inventé"] }];
		expect(await failureOf(readWifiAccess(signal))).toContain(
			"unexpected answer",
		);
	});
});
