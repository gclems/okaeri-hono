import { once } from "node:events";
import { connect } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHomeState } from "../../../server/home/home-state.ts";
import { isAllowedHost } from "../../../server/http/allowed-hosts.ts";
import { createApp } from "../../../server/http/app.ts";
import {
	type RunningServer,
	startServer,
} from "../../../server/http/server.ts";
import { noJournal } from "../journal/no-journal.ts";
import { noSun } from "../sun/no-sun.ts";
import { noNetwork, noWifiQrCode } from "../unifi/no-network.ts";

const allowed = ["okaeri.example.org"];

it.each([
	"127.0.0.1:3000",
	"192.168.1.10",
	"100.64.0.1:3000",
	"[::1]:3000",
	"[fd7a:115c::1]",
	"[::ffff:192.168.1.10]:80",
	"localhost:5173",
	"homeserver",
	"okaeri-hono:3000",
	"okaeri.example.ts.net",
	"OKAERI.Example.TS.NET.:443",
	"raspberry.local",
	"raspberry.lan",
	"raspberry.home.arpa",
	"raspberry.internal:3000",
	"okaeri.example.org",
	"Okaeri.Example.Org.:8443",
])("C1: accepts the host %s", (host) => {
	expect(isAllowedHost(host, allowed)).toBe(true);
});

it.each([
	undefined,
	"",
	" ",
	".",
	"evil.example",
	"evil.ts.net.attacker.com",
	"evil.local.attacker.com",
	"127.0.0.1.attacker.com",
	"xts.net",
	"ts.net",
	".ts.net",
	"evil..ts.net",
	"evil.ts.net..",
	"evil.xlocal",
	"example.org",
	"evil.okaeri.example.org",
	"okaeri.example.org.evil.example",
	"localhost@evil.example",
	"evil.example@localhost",
	"evil.example#.ts.net",
	"evil.example/.ts.net",
	"evil.example?.ts.net",
	"evil.example\\.ts.net",
	"evil.example%00.ts.net",
	"evil.example, localhost",
	"localhost, evil.example",
	"localhost:3000:80",
	"localhost:port",
	"localhost:123456",
	"évil.ts.net",
	"2130706433",
	"127.1",
	"0x7f000001",
	"0x7f.0.0.1",
	"0177.0.0.1",
	"256.0.0.1",
	"1.2.3.4.5",
	"evil.example.1",
	"[::1",
	"::1",
	"[::1]evil.example",
	"[127.0.0.1]",
	"[fe80::1%eth0]",
	"[v1.evil]",
	`${"a".repeat(300)}.ts.net`,
])("C1: refuses the host %j", (host) => {
	expect(isAllowedHost(host, allowed)).toBe(false);
});

let server: RunningServer;
const onRefused = vi.fn();

function createTestApp() {
	const home = createHomeState();
	return createApp({
		version: "test",
		webRoot: import.meta.dirname,
		checkDatabase: () => {},
		homeAssistantHealth: () => ({
			connected: false,
			...home.counts(),
		}),
		commands: { home, send: async () => "accepted" },
		journal: { home, journal: noJournal },
		wifiQrCode: noWifiQrCode,
		live: {
			home,
			sun: noSun,
			network: noNetwork,
			journal: noJournal,
			stopping: new AbortController().signal,
		},
		onError: () => {},
		hosts: { allowed, onRefused },
	});
}

beforeEach(async () => {
	onRefused.mockClear();
	server = await startServer(createTestApp(), 0);
});
afterEach(() => server.stop());

/** Status of a request written by hand, as no client would send it. */
async function send(...lines: string[]): Promise<number> {
	const socket = connect(server.port, "127.0.0.1");
	socket.write(`${lines.join("\r\n")}\r\nConnection: close\r\n\r\n`);
	const chunks: Buffer[] = [];
	socket.on("data", (chunk: Buffer) => chunks.push(chunk));
	await once(socket, "close");
	return Number(Buffer.concat(chunks).toString().split(" ")[1]);
}

it("C1: checks the real header, and no other", async () => {
	const get = "GET /healthz HTTP/1.1";
	expect(await send(get, "Host: okaeri.example.ts.net")).toBe(200);
	expect(await send(get, "Host: evil.example")).toBe(421);
	const forwarded = [
		"X-Forwarded-Host: localhost",
		"Forwarded: host=localhost",
	];
	expect(await send(get, "Host: evil.example", ...forwarded)).toBe(421);
	const absolute = "GET http://localhost/healthz HTTP/1.1";
	expect(await send(absolute, "Host: evil.example")).toBe(421);
});

it("C1: refuses several hosts, or none", async () => {
	const get = "GET /healthz HTTP/1.1";
	const hosts = ["Host: localhost", "Host: evil.example"];
	expect(await send(get, ...hosts)).toBeGreaterThanOrEqual(400);
	expect(await send(get, ...hosts.toReversed())).toBeGreaterThanOrEqual(400);
	expect(await send(get)).toBe(400);
	expect(await send("GET /healthz HTTP/1.0")).toBeGreaterThanOrEqual(400);
});

it("C1: protects every route, for every method", async () => {
	const app = createTestApp();
	const paths = new Set(
		app.routes.map(({ path }) =>
			path.replace("*", "anything").replace(":id", "x"),
		),
	);
	expect(paths).toContain("/api/live");
	for (const path of paths) {
		for (const method of ["GET", "HEAD", "POST", "PUT", "OPTIONS", "DELETE"]) {
			const response = await app.request(path, {
				method,
				headers: { Host: "evil.example" },
			});
			expect(response.status, `${method} ${path}`).toBe(421);
		}
	}
});

it("tells about each refused host once, and never fills the log", async () => {
	const app = createTestApp();
	const ask = (Host: string) => app.request("/", { headers: { Host } });
	await ask("evil.example");
	await ask("EVIL.example");
	await app.request("/");
	expect(onRefused.mock.calls).toEqual([
		["evil.example", false],
		[null, false],
	]);
	for (let index = 0; index < 100; index += 1) await ask(`${index}.example`);
	expect(onRefused).toHaveBeenCalledTimes(20);
	// Said once, with the last one.
	const last = onRefused.mock.calls.filter(([, isLast]) => isLast);
	expect(last).toEqual([["17.example", true]]);
});
