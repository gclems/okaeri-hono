import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { wifiQrCodeError } from "#shared/api.ts";
import { createApp } from "../../../server/http/app.ts";
import {
	UnifiAnswerError,
	UnifiUnreachableError,
} from "../../../server/unifi/unifi-request.ts";
import { createWifiQrCode } from "../../../server/unifi/wifi-qr-code.ts";
import { createHome } from "../home/create-home.ts";
import { noJournal } from "../journal/no-journal.ts";
import { noSun } from "../sun/no-sun.ts";
import { noNetwork } from "../unifi/no-network.ts";

const access = {
	name: "Invented",
	passphrase: "invented-passphrase",
	isHidden: false,
};
const readAccess = vi.fn();
const log = { info: vi.fn(), error: vi.fn() };
let stopping: AbortController;

beforeEach(() => {
	stopping = new AbortController();
	readAccess.mockReset().mockResolvedValue(access);
	log.error.mockClear();
});

// Whatever happens, neither the name nor the passphrase is logged.
afterEach(() =>
	expect(JSON.stringify(log.error.mock.calls)).not.toMatch(/invented/i),
);

function start({ isConfigured = true, spacingMs = 0, timeoutMs = 1_000 } = {}) {
	const home = createHome();
	const app = createApp({
		version: "test",
		webRoot: import.meta.dirname,
		checkDatabase: () => {},
		homeAssistantHealth: () => ({ connected: true, ...home.counts() }),
		commands: { home, send: async () => "accepted" },
		journal: { home, journal: noJournal },
		wifiQrCode: createWifiQrCode({
			readAccess: isConfigured ? readAccess : null,
			stopping: stopping.signal,
			log,
			timings: { spacingMs, timeoutMs },
		}),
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
	return (method = "GET", host = "localhost") =>
		app.request("/api/wifi/qr-code?at=1", { method, headers: { Host: host } });
}

function expectPrivate({ headers }: Response) {
	expect(headers.get("Cache-Control")).toBe("no-store");
	expect(headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
	expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
	expect(headers.get("Content-Security-Policy")).toMatch(
		/default-src 'none'.*sandbox/,
	);
}

it("gives an image, read again each time, that nobody may keep", async () => {
	const ask = start();
	const response = await ask();
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toBe("image/svg+xml");
	expectPrivate(response);
	const svg = await response.text();
	expect(svg).toMatch(/^<svg/);
	expect(svg).not.toMatch(/invented/i);
	readAccess.mockResolvedValue({ ...access, passphrase: "invented-again" });
	expect(await (await ask()).text()).not.toBe(svg);
	expect(readAccess).toHaveBeenCalledTimes(2);
});

it("reads nothing for a HEAD request, nor for an unknown host", async () => {
	const ask = start();
	const response = await ask("HEAD");
	expect(response.status).toBe(200);
	expectPrivate(response);
	expect((await ask("GET", "evil.example")).status).toBe(421);
	expect(readAccess).not.toHaveBeenCalled();
});

it.each([
	[
		"a refusal",
		new UnifiAnswerError("UniFi answered 401", 401),
		502,
		"refused",
	],
	[
		"a console that is off",
		new UnifiUnreachableError("ECONNREFUSED", false),
		502,
		"refused",
	],
	[
		"a console that is late",
		new UnifiUnreachableError("TimeoutError", true),
		504,
		"timeout",
	],
	["a surprise", new Error("invented-passphrase"), 502, "refused"],
])("answers %s with its own code", async (_, failure, status, error) => {
	readAccess.mockRejectedValue(failure);
	const response = await start()();
	expect(response.status).toBe(status);
	expectPrivate(response);
	expect(wifiQrCodeError.parse(await response.json())).toEqual({ error });
	expect(log.error).toHaveBeenCalledOnce();
});

it("gives up on a read that lasts", async () => {
	readAccess.mockImplementation(
		(signal: AbortSignal) =>
			new Promise((_, reject) =>
				signal.addEventListener("abort", () => reject(new Error("aborted"))),
			),
	);
	expect((await start({ timeoutMs: 20 })()).status).toBe(504);
});

it("is unavailable without UniFi, and while stopping", async () => {
	expect((await start({ isConfigured: false })()).status).toBe(503);
	const ask = start();
	readAccess.mockImplementation(
		(signal: AbortSignal) =>
			new Promise((_, reject) =>
				signal.addEventListener("abort", () => reject(new Error("aborted"))),
			),
	);
	const pending = ask();
	await vi.waitFor(() => expect(readAccess).toHaveBeenCalledOnce());
	stopping.abort();
	expect((await pending).status).toBe(503);
	expect((await ask()).status).toBe(503);
	expect(readAccess).toHaveBeenCalledOnce();
	expect(log.error).not.toHaveBeenCalled();
});

it("shares one read between close requests, even one after the other", async () => {
	const ask = start({ spacingMs: 150 });
	const all = await Promise.all(Array.from({ length: 20 }, () => ask()));
	expect(all.every(({ status }) => status === 200)).toBe(true);
	expect(readAccess).toHaveBeenCalledOnce();
	const startedAt = performance.now();
	await Promise.all(Array.from({ length: 20 }, () => ask()));
	expect(performance.now() - startedAt).toBeGreaterThan(80);
	expect(readAccess).toHaveBeenCalledTimes(2);
});
