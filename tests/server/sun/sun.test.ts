import { once } from "node:events";
import {
	createServer,
	type IncomingMessage,
	type Server,
	type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { addDays } from "#shared/paris-date.ts";
import { sunPhase } from "#shared/sun.ts";
import { type Database, openDatabase } from "../../../server/db/database.ts";
import { createMetNorway } from "../../../server/sun/met-norway.ts";
import {
	type Sun,
	type SunOptions,
	startSun,
} from "../../../server/sun/sun.ts";
import { createSunStore } from "../../../server/sun/sun-store.ts";

const place = { latitude: 12.345678, longitude: -3.1 };
const rounded = { latitude: 12.3457, longitude: -3.1 };

/** As MET Norway answers, for an invented place. */
const answerFor = (date: string, offset = "+01:00") => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [-3.1, 12.3457] },
	properties: {
		body: "Sun",
		sunrise: { time: `${date}T08:30${offset}`, azimuth: 120.5 },
		sunset: { time: `${date}T17:15${offset}`, azimuth: 239.1 },
		solarnoon: {
			time: `${date}T12:52${offset}`,
			disc_centre_elevation: 20.3,
			visible: true,
		},
		solarmidnight: {
			time: `${date}T00:52${offset}`,
			disc_centre_elevation: -62,
			visible: false,
		},
	},
});

let server: Server;
let url: string;
let requests: { url: URL; agent: string | undefined }[];
/** How many requests were being answered at once, at most. */
let atOnce: number;
let respond: (date: string, response: ServerResponse) => void;
let database: Database;
let suns: Sun[];
const log = { info: vi.fn(), error: vi.fn() };

const give = (response: ServerResponse, body: unknown) =>
	response.end(JSON.stringify(body));

beforeEach(async () => {
	requests = [];
	suns = [];
	atOnce = 0;
	log.error.mockClear();
	respond = (date, response) => give(response, answerFor(date));
	let current = 0;
	server = createServer((request: IncomingMessage, response) => {
		const asked = new URL(request.url ?? "", url);
		requests.push({ url: asked, agent: request.headers["user-agent"] });
		current += 1;
		atOnce = Math.max(atOnce, current);
		response.on("close", () => {
			current -= 1;
		});
		respond(asked.searchParams.get("date") ?? "", response);
	}).listen(0, "127.0.0.1");
	await once(server, "listening");
	url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/sun`;
	database = openDatabase(":memory:");
	vi.useFakeTimers({
		toFake: ["Date", "setInterval", "clearInterval"],
		now: new Date("2027-01-15T12:00:00Z"),
	});
});

afterEach(async () => {
	for (const sun of suns) sun.stop();
	vi.useRealTimers();
	server.closeAllConnections();
	server.close();
	database.close();
});

function start(options: Partial<SunOptions> = {}, where = rounded) {
	const sun = startSun({
		readPhase: createMetNorway({
			url,
			userAgent: "Okaeri/test",
			place,
			timeoutMs: 200,
		}),
		store: createSunStore(database.queries, where),
		log,
		...options,
	});
	suns.push(sun);
	return sun;
}

const days = (from: string, count: number) =>
	Array.from({ length: count }, (_, index) => addDays(from, index));
const datesOf = (sun: Sun) => sun.phases().map(({ date }) => date);
const asked = () =>
	requests.map(({ url }) => url.searchParams.get("date") ?? "");
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

it("loads 7 days before and after today, one at a time, and tells once", async () => {
	const sun = start();
	const listener = vi.fn();
	sun.subscribe(listener);
	expect(sun.phases()).toEqual([]);
	await vi.waitFor(() => expect(sun.phases()).toHaveLength(15));
	expect(datesOf(sun)).toEqual(days("2027-01-08", 15));
	expect(atOnce).toBe(1);
	expect(requests[0]?.agent).toBe("Okaeri/test");
	expect(Object.fromEntries(requests[0]?.url.searchParams ?? [])).toEqual({
		lat: "12.3457",
		lon: "-3.1",
		date: "2027-01-08",
		offset: "+01:00",
	});
	expect(sun.phases()[7]).toEqual({
		date: "2027-01-15",
		sunrise: { at: "2027-01-15T07:30:00.000Z", azimuth: 120.5 },
		sunset: { at: "2027-01-15T16:15:00.000Z", azimuth: 239.1 },
		solarNoon: { at: "2027-01-15T11:52:00.000Z", elevation: 20.3 },
		solarMidnight: { at: "2027-01-14T23:52:00.000Z", elevation: -62 },
	});
	for (const phase of sun.phases()) sunPhase.parse(phase);
	await vi.waitFor(() =>
		expect(listener).toHaveBeenCalledExactlyOnceWith({
			type: "sun.updated",
			phases: sun.phases(),
		}),
	);
	expect(log.error).not.toHaveBeenCalled();
});

it("asks nothing after a restart, then the one missing day at 4:00 in Paris", async () => {
	const first = start();
	await vi.waitFor(() => expect(first.phases()).toHaveLength(15));
	first.stop();
	requests = [];

	const sun = start();
	expect(sun.phases()).toEqual(first.phases());
	await settle();
	expect(requests).toEqual([]);

	vi.setSystemTime("2027-01-16T02:59:50Z");
	vi.advanceTimersByTime(5_000);
	await settle();
	expect(requests).toEqual([]);
	vi.advanceTimersByTime(20_000);
	await vi.waitFor(() => expect(datesOf(sun)).toEqual(days("2027-01-09", 15)));
	expect(asked()).toEqual(["2027-01-23"]);
	// The day that is too old is forgotten there as well.
	expect(createSunStore(database.queries, rounded).read()).toHaveLength(15);
});

it("asks for the offset of Paris on each day", async () => {
	vi.setSystemTime("2027-03-28T12:00:00Z");
	const sun = start();
	await vi.waitFor(() => expect(sun.phases()).toHaveLength(15));
	const offsets = requests.map(({ url }) => url.searchParams.get("offset"));
	expect(offsets.slice(6, 9)).toEqual(["+01:00", "+01:00", "+02:00"]);
});

it("asks again after a move", async () => {
	const first = start();
	await vi.waitFor(() => expect(first.phases()).toHaveLength(15));
	first.stop();
	const moved = { latitude: 1, longitude: 2 };
	const sun = start({}, moved);
	expect(sun.phases()).toEqual([]);
	await vi.waitFor(() => expect(sun.phases()).toHaveLength(15));
	expect(createSunStore(database.queries, moved).read()).toHaveLength(15);
	expect(createSunStore(database.queries, rounded).read()).toEqual([]);
});

it("accepts days without sunrise nor sunset", async () => {
	respond = (date, response) => {
		const answer = answerFor(date);
		give(response, {
			properties: {
				...answer.properties,
				sunrise: { time: null, azimuth: null },
				sunset: null,
			},
		});
	};
	const sun = start();
	await vi.waitFor(() => expect(sun.phases()).toHaveLength(15));
	expect(sun.phases()[0]).toMatchObject({
		sunrise: null,
		sunset: null,
		solarNoon: { elevation: 20.3 },
	});
	expect(createSunStore(database.queries, rounded).read()).toContainEqual(
		sun.phases()[0],
	);
});

const fast = { retryMinMs: 5, refusedRetryMinMs: 60_000, retryMaxMs: 20 };

it("keeps what it got before a failure, and goes on later", async () => {
	let isDown = true;
	respond = (date, response) => {
		if (isDown && date > "2027-01-10") response.writeHead(500).end();
		else give(response, answerFor(date));
	};
	const sun = start({ timings: fast });
	await vi.waitFor(() => expect(requests.length).toBeGreaterThan(6));
	expect(datesOf(sun)).toEqual(days("2027-01-08", 3));
	// Stops at the first failure instead of trying each day.
	expect(new Set(asked().slice(3))).toEqual(new Set(["2027-01-11"]));
	isDown = false;
	await vi.waitFor(() => expect(sun.phases()).toHaveLength(15));
	expect(log.error).toHaveBeenCalledExactlyOnceWith(
		"Sun phases not loaded, retrying",
		"MET Norway answered 500",
	);
});

it.each([403, 429])("does not insist after a %i", async (status) => {
	respond = (_, response) => response.writeHead(status).end();
	start({ timings: { ...fast, retryMaxMs: 60_000 } });
	await settle();
	expect(requests).toHaveLength(1);
	expect(log.error).toHaveBeenCalledOnce();
});

it.each([
	["4:00 comes", "2027-01-16T02:59:55Z"],
	["the clock is set", "2027-03-20T12:00:00Z"],
])("waits as long after a refusal when %s", async (_, time) => {
	const timings = { ...fast, refusedRetryMinMs: 400, retryMaxMs: 400 };
	const tick = () => {
		vi.setSystemTime(time);
		vi.advanceTimersByTime(20_000);
	};
	respond = (_, response) => response.writeHead(429).end();
	start({ timings });
	await vi.waitFor(() => expect(log.error).toHaveBeenCalled());
	tick();
	await settle();
	expect(requests).toHaveLength(1);
	// The wait still ends by itself.
	await vi.waitFor(() => expect(requests).toHaveLength(2), 2_000);
});

it("waits as long when 4:00 comes during the refused request", async () => {
	let refuse = () => {};
	respond = (_, response) => {
		refuse = () => response.writeHead(403).end();
	};
	start({ timings: { ...fast, retryMaxMs: 60_000 } });
	await vi.waitFor(() => expect(requests).toHaveLength(1));
	vi.setSystemTime("2027-01-16T02:59:55Z");
	vi.advanceTimersByTime(20_000);
	refuse();
	await vi.waitFor(() => expect(log.error).toHaveBeenCalledOnce());
	await settle();
	expect(requests).toHaveLength(1);
});

it("tries again at 4:00 after an ordinary failure", async () => {
	respond = (_, response) => response.writeHead(500).end();
	const slow = { ...fast, retryMinMs: 60_000, retryMaxMs: 60_000 };
	const sun = start({ timings: slow });
	await vi.waitFor(() => expect(log.error).toHaveBeenCalled());
	respond = (date, response) => give(response, answerFor(date));
	vi.setSystemTime("2027-01-16T02:59:55Z");
	vi.advanceTimersByTime(20_000);
	await vi.waitFor(() => expect(sun.phases()).toHaveLength(15));
});

it.each([
	[
		"never ends",
		"TimeoutError",
		(response: ServerResponse) => void response.write("{"),
	],
	[
		"is cut",
		"UND_ERR_SOCKET",
		(response: ServerResponse) =>
			void response.write("{", () => response.destroy()),
	],
])("tries no other day when a body %s", async (_, reason, answer) => {
	respond = (_date, response) => answer(response.writeHead(200));
	start({ timings: { ...fast, retryMinMs: 60_000, retryMaxMs: 60_000 } });
	await vi.waitFor(() => expect(log.error).toHaveBeenCalled(), 2_000);
	await settle();
	expect(requests).toHaveLength(1);
	expect(log.error).toHaveBeenCalledExactlyOnceWith(
		"Sun phases not loaded, retrying",
		`MET Norway is unreachable (${reason})`,
	);
});

it.each([
	["an unexpected answer", "{}"],
	["something else than JSON", "<html>"],
	[
		"an hour without offset",
		JSON.stringify({ properties: { sunrise: { time: "2027-01-12T08:00" } } }),
	],
])("skips a day answered with %s", async (_, body) => {
	respond = (date, response) => {
		if (date === "2027-01-12") response.end(body);
		else give(response, answerFor(date));
	};
	const sun = start();
	await vi.waitFor(() => expect(sun.phases()).toHaveLength(14));
	expect(datesOf(sun)).not.toContain("2027-01-12");
});

it("gives up on a silent server, without telling the coordinates", async () => {
	respond = () => {};
	start({ timings: fast });
	await vi.waitFor(() => expect(log.error).toHaveBeenCalled(), 2_000);
	server.closeAllConnections();
	const output = JSON.stringify(log.error.mock.calls);
	expect(output).toContain("TimeoutError");
	expect(output).not.toMatch(/12\.34|3\.1/);
});

it("stops in the middle of a request", async () => {
	respond = () => {};
	const sun = start();
	await vi.waitFor(() => expect(requests).toHaveLength(1));
	sun.stop();
	await settle();
	expect(requests).toHaveLength(1);
	expect(log.error).not.toHaveBeenCalled();
});

it("goes on from memory when the database fails", async () => {
	const broken = openDatabase(":memory:");
	const store = createSunStore(broken.queries, rounded);
	broken.close();
	const sun = start({ store });
	await vi.waitFor(() => expect(sun.phases()).toHaveLength(15));
	expect(log.error).toHaveBeenCalledWith(
		"Sun phases not stored",
		expect.anything(),
	);
});
