import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Health } from "#shared/api.ts";
import {
	FakeHomeAssistant,
	TOKEN,
} from "./home-assistant/fake-home-assistant.ts";
import { LiveReader } from "./http/live-reader.ts";

const root = join(import.meta.dirname, "../..");
let folder: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "okaeri-process-"));
});

afterEach(() => rmSync(folder, { recursive: true }));

async function freePort(): Promise<number> {
	const server = createServer().listen(0);
	await once(server, "listening");
	const address = server.address();
	server.close();
	if (!address || typeof address === "string") throw new Error("No port");
	return address.port;
}

function start(environment: Record<string, string>, script = "server/main.ts") {
	const child = spawn(process.execPath, [script], {
		cwd: root,
		env: {
			...process.env,
			DATABASE_PATH: join(folder, "data/okaeri.sqlite"),
			// Nothing listens on this port.
			HOME_ASSISTANT_URL: "127.0.0.1:1",
			HOME_ASSISTANT_SCHEME: "ws",
			HOME_ASSISTANT_TOKEN: TOKEN,
			...environment,
		},
	});
	const output = { text: "", standard: "" };
	child.stdout.on("data", (chunk) => {
		output.text += chunk;
		output.standard += chunk;
	});
	child.stderr.on("data", (chunk) => {
		output.text += chunk;
	});
	return { child, output, exit: once(child, "exit") };
}

async function readHealth(port: number): Promise<Health> {
	const response = await fetch(`http://localhost:${port}/healthz`);
	expect(response.status).toBe(200);
	return (await response.json()) as Health;
}

it("F13: serves screens without Home Assistant, and stops at once", async () => {
	const port = await freePort();
	const { child, output, exit } = start({ PORT: String(port) });
	try {
		await expect
			.poll(() => output.text, { timeout: 5_000 })
			.toContain("Okaeri started");
		expect((await readHealth(port)).homeAssistant).toEqual({
			connected: false,
			rooms: null,
			devices: null,
			entities: null,
		});
		expect(existsSync(join(folder, "data/okaeri.sqlite"))).toBe(true);
		const screen = await LiveReader.open(`http://localhost:${port}/api/live`);
		await expect
			.poll(() => screen.messages)
			.toEqual([
				{
					type: "snapshot",
					buildId: "dev",
					home: { connected: false, rooms: [], devices: [] },
				},
			]);
	} finally {
		child.kill("SIGTERM");
	}
	const startedAt = performance.now();
	expect(await exit).toEqual([0, null]);
	// Well before the server cuts what is left by force.
	expect(performance.now() - startedAt).toBeLessThan(2_000);
	expect(output.text).toContain("Okaeri stopped");
}, 10_000);

it("refuses to start with an invalid configuration", async () => {
	const { output, exit } = start({ PORT: "door" });
	expect((await exit)[0]).toBe(1);
	expect(output.text).toContain("PORT");
}, 10_000);

describe("with Home Assistant", () => {
	let fake: FakeHomeAssistant;

	beforeEach(async () => {
		fake = new FakeHomeAssistant();
		await fake.start();
	});

	afterEach(() => fake.stop());

	/** Starts, waits for the home, then stops. */
	async function runOnce() {
		const port = await freePort();
		const { child, output, exit } = start({
			PORT: String(port),
			HOME_ASSISTANT_URL: fake.address,
		});
		try {
			await expect
				.poll(() => output.text, { timeout: 5_000 })
				.toContain("Home Assistant loaded");
			const { homeAssistant } = await readHealth(port);
			// From here, the connection is half-open: closing it gets no answer.
			fake.isSilent = true;
			const startedAt = performance.now();
			child.kill("SIGTERM");
			expect(await exit).toEqual([0, null]);
			expect(performance.now() - startedAt).toBeLessThan(2_000);
			expect(output.text).not.toContain(TOKEN);
			return homeAssistant;
		} finally {
			fake.isSilent = false;
			child.kill("SIGKILL");
		}
	}

	it("F2: finds the home again after a restart without its database", async () => {
		const first = await runOnce();
		expect(first).toEqual({
			connected: true,
			rooms: 2,
			devices: 3,
			entities: 2,
		});
		rmSync(join(folder, "data"), { recursive: true });
		expect(await runOnce()).toEqual(first);
	}, 15_000);

	it("captures the home on the standard output alone", async () => {
		fake.home.areas.push("malformed");
		const { output, exit } = start(
			{ HOME_ASSISTANT_URL: fake.address },
			"server/home-assistant/capture.ts",
		);
		expect((await exit)[0]).toBe(0);
		expect(JSON.parse(output.standard).counts).toEqual({
			rooms: 2,
			devices: 3,
			entities: 2,
			states: 4,
			inputs: 1,
		});
		expect(output.text).toContain("Malformed");
		// Reads, and nothing else.
		expect(fake.received.toSorted()).toEqual([
			"auth",
			"config/area_registry/list",
			"config/device_registry/list",
			"config/entity_registry/list",
			"get_states",
		]);
	}, 10_000);

	it("fails to capture when the token is refused", async () => {
		fake.token = "other";
		const { output, exit } = start(
			{ HOME_ASSISTANT_URL: fake.address },
			"server/home-assistant/capture.ts",
		);
		expect((await exit)[0]).toBe(1);
		expect(output.standard).toBe("");
		expect(output.text).toContain("refused the token");
		expect(output.text).not.toContain(TOKEN);
	}, 10_000);
});
