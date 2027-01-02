import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import {
	createServer as createHttpServer,
	type RequestListener,
	type Server,
	type ServerResponse,
} from "node:http";
import { createServer as createHttpsServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const API_KEY = "an-invented-key";
const ROOT = "/proxy/network/integrations/v1";

/** Made for each run: no private key, even useless, in a public repository. */
function createCertificate() {
	const folder = mkdtempSync(join(tmpdir(), "okaeri-unifi-"));
	const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
	try {
		execFileSync(
			"openssl",
			[
				...["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1"],
				...["-subj", "/CN=unifi.invalid", "-keyout", key, "-out", cert],
			],
			{ stdio: "pipe" },
		);
		return { key: readFileSync(key), cert: readFileSync(cert) };
	} finally {
		rmSync(folder, { recursive: true });
	}
}

type Broadcast = { id: string; name?: unknown } & Record<string, unknown>;

/** A UniFi console with a self-signed certificate. Everything is invented. */
export class FakeUnifi {
	sites = ["site-1"];
	devices = ["router"];
	/** What follows `uplink`, by device. */
	uplinks: Record<string, unknown> = {
		router: { rxRateBps: 8_000_000, txRateBps: 800_000 },
	};
	broadcasts: Broadcast[] = [
		{
			id: "wifi-1",
			name: "Réseau; inventé",
			hideName: false,
			securityConfiguration: {
				type: "WPA2_PERSONAL",
				passphrase: 'invented:"pass"',
			},
		},
	];
	/** Paths asked for, in order. */
	requests: string[] = [];
	/** How many requests were being answered at once, at most. */
	atOnce = 0;
	/** Answers instead of the console. Returns false to let it do so. */
	intercept: (path: string, response: ServerResponse) => boolean = () => false;
	#server: Server | undefined;
	#isSecure: boolean;

	constructor({ isSecure = true } = {}) {
		this.#isSecure = isSecure;
	}

	get url(): string {
		const address = this.#server?.address() as AddressInfo | undefined;
		return `${this.#isSecure ? "https" : "http"}://127.0.0.1:${address?.port}`;
	}

	async start(): Promise<void> {
		let current = 0;
		const listener: RequestListener = (request, response) => {
			const path = (request.url ?? "").replace(ROOT, "");
			this.requests.push(path);
			current += 1;
			this.atOnce = Math.max(this.atOnce, current);
			response.on("close", () => {
				current -= 1;
			});
			if (this.intercept(path, response)) return;
			if (request.headers["x-api-key"] !== API_KEY) {
				response.writeHead(401).end();
				return;
			}
			const body = request.url?.startsWith(ROOT) && this.#answer(path);
			if (body) response.end(JSON.stringify(body));
			else response.writeHead(404).end('{"statusCode":404}');
		};
		this.#server = this.#isSecure
			? createHttpsServer(createCertificate(), listener)
			: createHttpServer(listener);
		this.#server.listen(0, "127.0.0.1");
		await once(this.#server, "listening");
	}

	stop(): void {
		this.#server?.closeAllConnections();
		this.#server?.close();
	}

	#answer(path: string): unknown {
		const list = (items: { id: string }[]) => ({
			offset: 0,
			limit: 25,
			count: items.length,
			totalCount: items.length,
			data: items,
		});
		if (path === "/sites") return list(this.sites.map((id) => ({ id })));
		const [, , site = "", ...rest] = path.split("/");
		if (!this.sites.includes(site)) return null;
		const [kind, id = "", ...end] = rest;
		if (kind === "devices") {
			if (!id) return list(this.devices.map((device) => ({ id: device })));
			if (!this.devices.includes(id)) return null;
			return end.join("/") === "statistics/latest"
				? { uptimeSec: 60, uplink: this.uplinks[id] }
				: null;
		}
		if (rest.join("/") === "wifi/broadcasts") {
			return list(this.broadcasts.map(({ id, name }) => ({ id, name })));
		}
		return this.broadcasts.find((item) => item.id === end[0]) ?? null;
	}
}
