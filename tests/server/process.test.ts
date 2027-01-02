import { spawn } from "node:child_process";
import { once } from "node:events";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Health, type JournalEvent, journalPage } from "#shared/api.ts";
import { parisDate } from "#shared/paris-date.ts";
import { startOfParisDay } from "../../server/lib/paris-clock.ts";
import {
	FakeHomeAssistant,
	state,
	TOKEN,
} from "./home-assistant/fake-home-assistant.ts";
import { LiveReader } from "./http/live-reader.ts";
import { API_KEY, FakeUnifi } from "./unifi/fake-unifi.ts";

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
			// Nothing listens on port 1.
			HOME_ASSISTANT_URL: "127.0.0.1:1",
			MET_NO_URL: "http://127.0.0.1:1",
			UNIFY_URL: "",
			UNIFY_API_KEY: "",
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

async function readJournal(port: number): Promise<JournalEvent[]> {
	const response = await fetch(`http://localhost:${port}/api/journal`);
	return journalPage.parse(await response.json()).events;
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
					sun: [],
					network: { isConfigured: false, rate: null },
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

it("refuses to start with a database it cannot migrate", async () => {
	mkdirSync(join(folder, "data"));
	writeFileSync(
		join(folder, "data/okaeri.sqlite"),
		"This is not a database, and long enough to tell.",
	);
	const { output, exit } = start({ PORT: String(await freePort()) });
	expect((await exit)[0]).toBe(1);
	expect(output.text).toContain("The database could not be migrated");
}, 10_000);

it("refuses to start with an invalid configuration", async () => {
	const { output, exit } = start({ PORT: "door" });
	expect((await exit)[0]).toBe(1);
	expect(output.text).toContain("PORT");
}, 10_000);

it("starts without UniFi when its configuration cannot be used", async () => {
	const port = await freePort();
	const { child, output, exit } = start({
		PORT: String(port),
		UNIFY_URL: "private.example",
		UNIFY_API_KEY: API_KEY,
	});
	try {
		await expect
			.poll(() => output.text, { timeout: 5_000 })
			.toContain("Okaeri started");
		const screen = await LiveReader.open(`http://localhost:${port}/api/live`);
		await expect
			.poll(() => screen.messages[0])
			.toMatchObject({ network: { isConfigured: false, rate: null } });
		screen.close();
		expect(output.text.match(/UniFi/g)).toHaveLength(1);
		expect(output.text).toContain("UNIFY_URL: expected");
		expect(output.text).not.toMatch(/private\.example|invented/);
	} finally {
		child.kill("SIGTERM");
		await exit;
	}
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

	it("F14: still knows the past hours of the day after a restart", async () => {
		const entityId = "weather.ville_inventee";
		fake.home.devices.push({
			id: "weather",
			name: "Ville inventée",
			manufacturer: "Météo-France",
			model: "Météo-France mobile API",
			entry_type: "service",
		});
		fake.home.entities.push({ entity_id: entityId, device_id: "weather" });
		fake.home.states.push(state(entityId, "rainy", { temperature_unit: "°C" }));
		const midnight = startOfParisDay(parisDate(new Date()));
		const first = { datetime: midnight.toISOString(), temperature: 1 };
		const last = {
			datetime: new Date(midnight.getTime() + 25 * 3_600_000).toISOString(),
			temperature: 2,
		};

		/** The hours that a screen knows, once Home Assistant has answered. */
		async function readHours() {
			fake.forecastReads = [];
			fake.change(entityId, "rainy");
			const port = await freePort();
			const { child, output, exit } = start({
				PORT: String(port),
				HOME_ASSISTANT_URL: fake.address,
			});
			try {
				await expect
					.poll(() => output.text, { timeout: 5_000 })
					.toContain("Okaeri started");
				const screen = await LiveReader.open(
					`http://localhost:${port}/api/live`,
				);
				await expect.poll(() => fake.forecastReads).toHaveLength(2);
				// Told after the forecasts, over the same connection.
				fake.change(entityId, "fog");
				const latest = () => {
					const message = screen.messages.at(-1);
					return message?.type === "device.updated" &&
						message.device.type === "weather"
						? message.device
						: null;
				};
				await expect.poll(() => latest()?.condition).toBe("fog");
				screen.close();
				return latest()?.hourlyForecasts.map(({ at }) => at);
			} finally {
				child.kill("SIGTERM");
				await exit;
			}
		}

		fake.forecasts.hourly = [first, last];
		const both = [first, last].map(({ datetime }) => datetime);
		expect(await readHours()).toEqual(both);
		fake.forecasts.hourly = [last];
		expect(await readHours()).toEqual(both);
	}, 20_000);

	it("keeps the journal through a restart, down to the last change", async () => {
		const lamp = "light.entree";
		const door = "lock.porte";
		fake.home.devices.push(
			{ id: "lamp", name: "Entrée", manufacturer: "Philips", area_id: "salon" },
			{ id: "door", manufacturer: "Aqara", model: "Aqara Smart Lock U200" },
		);
		fake.home.entities.push(
			{ entity_id: lamp, device_id: "lamp", name: "Lumière" },
			{ entity_id: door, device_id: "door" },
		);
		fake.home.states.push(
			state(lamp, "off"),
			state(door, "locked", { changed_by: "Somebody" }),
		);

		/** Runs for a while, and returns the journal and what was logged. */
		async function runWith(action: (port: number) => Promise<void>) {
			const port = await freePort();
			const { child, output, exit } = start({
				PORT: String(port),
				HOME_ASSISTANT_URL: fake.address,
			});
			try {
				await expect
					.poll(() => output.text, { timeout: 5_000 })
					.toContain("Home Assistant loaded");
				await expect.poll(() => readJournal(port)).not.toEqual([]);
				await action(port);
				return { events: await readJournal(port), output };
			} finally {
				child.kill("SIGTERM");
				await exit;
				expect(output.text).toContain("Okaeri stopped");
				expect(output.text).not.toMatch(/Somebody|Journal not saved/);
			}
		}

		const first = await runWith(async (port) => {
			const screen = await LiveReader.open(`http://localhost:${port}/api/live`);
			// Beyond the time during which changes are merged.
			await sleep(2_100);
			fake.change(lamp, "on", { brightness: 255 });
			// Not written yet when the process is told to stop.
			await expect
				.poll(() =>
					screen.messages.some(({ type }) => type === "device.updated"),
				)
				.toBe(true);
			screen.close();
		});
		expect(first.events.map(({ value }) => value).toSorted()).toEqual(
			expect.arrayContaining(["locked", "off"]),
		);

		fake.change(door, "unlocked", { changed_by: "Somebody" });
		const second = await runWith(async (port) => {
			const count = async () => (await readJournal(port)).length;
			await expect.poll(() => count()).toBe(4);
		});
		expect(
			second.events.map(({ entityId, value, changes }) => [
				entityId,
				value,
				changes,
			]),
		).toEqual([
			[door, "unlocked", ["value"]],
			[lamp, "on", ["value", "brightness"]],
			...first.events
				.filter(({ value }) => value !== "on")
				.map(({ entityId, value, changes }) => [entityId, value, changes]),
		]);
		expect(second.events[1]).toMatchObject({
			entityName: "Lumière",
			device: { id: "lamp", name: "Entrée" },
			room: { id: "salon", name: "Salon" },
		});
	}, 20_000);

	it("goes on without UniFi, then shows its rates, and logs no secret", async () => {
		const unifi = new FakeUnifi();
		await unifi.start();
		unifi.intercept = (_, response) => {
			response.writeHead(500).end();
			return true;
		};
		const port = await freePort();
		const { child, output, exit } = start({
			PORT: String(port),
			HOME_ASSISTANT_URL: fake.address,
			UNIFY_URL: unifi.url,
			UNIFY_API_KEY: API_KEY,
		});
		try {
			await expect
				.poll(() => output.text, { timeout: 5_000 })
				.toContain("UniFi answered 500");
			await expect.poll(() => output.text).toContain("Home Assistant loaded");
			expect((await readHealth(port)).homeAssistant.connected).toBe(true);
			const screen = await LiveReader.open(`http://localhost:${port}/api/live`);
			await expect
				.poll(() => screen.messages[0])
				.toMatchObject({
					home: { connected: true },
					network: { isConfigured: true, rate: null },
				});
			unifi.intercept = () => false;
			await expect
				.poll(() => screen.messages.at(-1), { timeout: 8_000 })
				.toMatchObject({
					type: "network.updated",
					network: { rate: { download: 8_000_000 } },
				});
			const qrCode = await fetch(`http://localhost:${port}/api/wifi/qr-code`);
			expect(qrCode.status).toBe(200);
			expect(await qrCode.text()).toMatch(/^<svg/);
			expect(JSON.stringify(screen.messages)).not.toMatch(/invent|WIFI:/);
			screen.close();
			// The next request will get no answer: it must not delay the stop.
			unifi.requests = [];
			unifi.intercept = () => true;
			await expect
				.poll(() => unifi.requests, { timeout: 4_000 })
				.toHaveLength(1);
			const startedAt = performance.now();
			child.kill("SIGTERM");
			expect(await exit).toEqual([0, null]);
			expect(performance.now() - startedAt).toBeLessThan(2_000);
			expect(output.text).not.toMatch(/invented|site-1/);
			expect(output.text).not.toContain(new URL(unifi.url).host);
		} finally {
			child.kill("SIGKILL");
			unifi.stop();
		}
	}, 25_000);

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
