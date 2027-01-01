import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JournalEvent } from "#shared/api.ts";
import { followJournal, type JournalView } from "./follow-journal.ts";
import { describeChange, formatInstant } from "./journal.ts";
import { JournalCard, JournalEvents } from "./journal-card.tsx";
import { readJournal } from "./read-journal.ts";

const event = (overrides: Partial<JournalEvent> = {}): JournalEvent => ({
	id: 1,
	entityId: "light.a",
	entityName: "Lampe",
	device: { id: "a", name: "lampadaire" },
	room: { id: "salon", name: "salon" },
	value: "on",
	attributes: {},
	changes: ["value"],
	at: "2027-01-15T12:00:00.000Z",
	...overrides,
});

describe("says what happened as Laravel does", () => {
	const bright = { brightness: 180, rgb_color: [1, 2, 3] };
	const celsius = { unit_of_measurement: "°C" };
	it.each<[string, string, string | null, object, string[]]>([
		["allumée – 71%", "light.a", "on", bright, ["value", "brightness"]],
		["allumée", "light.a", "on", {}, ["value"]],
		// Given as null by a bulb that has none.
		["allumée", "light.a", "on", { brightness: null }, ["value"]],
		["éteinte", "light.a", "off", {}, ["value", "brightness"]],
		["luminosité 71%", "light.a", "on", bright, ["brightness", "rgb_color"]],
		["couleur modifiée", "light.a", "on", bright, ["rgb_color"]],
		["brightness", "light.a", "on", {}, ["brightness"]],
		["–", "light.a", null, {}, ["value", "brightness"]],
		["1\u202f234,6°C", "sensor.t", "1234.56", celsius, ["value"]],
		["20", "sensor.rain", "20", {}, ["value"]],
		["0", "sensor.rain", "0", {}, ["value"]],
		["–", "sensor.t", null, celsius, ["value"]],
		["", "sensor.t", "", {}, ["value"]],
		["locked", "lock.porte", "locked", { changed_by: "a" }, ["value"]],
		["changed_by", "lock.porte", "locked", { changed_by: "b" }, ["changed_by"]],
		[
			"latitude, longitude",
			"device_tracker.r4",
			"not_home",
			{ latitude: 45, longitude: 3 },
			["latitude", "longitude"],
		],
	])("%s", (text, entityId, value, attributes, changes) => {
		const change = { entityId, value, attributes: { ...attributes }, changes };
		expect(describeChange(change)).toBe(text);
	});
});

it("F14: gives the hour in Paris, and the day unless it is today", () => {
	const at = "2027-01-15T23:05:00.000Z";
	expect(formatInstant(at, "2027-01-16")).toBe("00:05");
	expect(formatInstant(at, "2027-01-15")).toBe("sam. 00:05");
	expect(formatInstant("2027-07-15T12:05:00Z", "2027-07-16")).toBe(
		"jeu. 14:05",
	);
});

describe("follows the journal", () => {
	let views: JournalView<number>[];
	let answers: PromiseWithResolvers<number[]>[];
	const read = vi.fn(() => {
		const answer = Promise.withResolvers<number[]>();
		answers.push(answer);
		return answer.promise;
	});
	const settle = () => vi.advanceTimersByTimeAsync(0);
	const start = () => followJournal(read, (view) => views.push(view));

	beforeEach(() => {
		vi.useFakeTimers();
		views = [];
		answers = [];
		read.mockClear();
	});
	afterEach(() => vi.useRealTimers());

	it("groups close requests, and never reads twice at once", async () => {
		const { refresh } = start();
		refresh();
		expect(read).toHaveBeenCalledOnce();
		for (let index = 0; index < 50; index += 1) refresh();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(read).toHaveBeenCalledOnce();

		// What was asked meanwhile comes next, so that the last answer wins.
		answers[0]?.resolve([1]);
		await settle();
		expect(read).toHaveBeenCalledTimes(2);
		answers[1]?.resolve([2]);
		await settle();
		expect(views.map(({ events }) => events)).toEqual([[1], [2]]);

		for (let index = 0; index < 50; index += 1) refresh();
		await vi.advanceTimersByTimeAsync(999);
		expect(read).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(1);
		expect(read).toHaveBeenCalledTimes(3);
		answers[2]?.resolve([3]);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(read).toHaveBeenCalledTimes(3);
	});

	it("keeps what it knows after a failure, and tries again", async () => {
		start().refresh();
		answers[0]?.reject(new Error("down"));
		await settle();
		expect(views).toEqual([{ events: null, hasFailed: true }]);
		await vi.advanceTimersByTimeAsync(30_000);
		answers[1]?.resolve([1]);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(views.at(-1)).toEqual({ events: [1], hasFailed: false });
		expect(read).toHaveBeenCalledTimes(2);
	});

	it("drops an answer that comes once it is no longer displayed", async () => {
		const { refresh, stop } = start();
		refresh();
		stop();
		answers[0]?.resolve([1]);
		await settle();
		refresh();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(views).toEqual([]);
		expect(read).toHaveBeenCalledOnce();
	});
});

it("reads the latest events, or says that it cannot", async () => {
	const answering = (body: unknown, status = 200) =>
		vi.fn<typeof fetch>(async () => Response.json(body, { status }));
	const request = answering({ events: [event()], next: 1 });
	expect(await readJournal(10, request)).toEqual([event()]);
	expect(request.mock.calls[0]?.[0]).toBe("/api/journal?limit=10");
	await expect(
		readJournal(10, answering({ error: "internal_error" }, 500)),
	).rejects.toThrow("500");
	await expect(readJournal(10, answering({ events: [{}] }))).rejects.toThrow();
});

describe("the card", () => {
	const render = (view: JournalView<JournalEvent>) =>
		renderToStaticMarkup(createElement(JournalEvents, view));

	it("waits for the first answer", () => {
		const card = renderToStaticMarkup(createElement(JournalCard));
		expect(card).toContain("Historique");
		expect(card).toContain("En attente de l’historique…");
	});

	it("shows events, and what is not known", () => {
		const list = render({
			events: [
				event(),
				event({
					id: 2,
					value: null,
					entityName: null,
					device: null,
					room: null,
				}),
			],
			hasFailed: false,
		});
		expect(list.match(/<li /g)).toHaveLength(2);
		expect(list).toContain("lampadaire");
		expect(list).toContain("allumée");
		expect(list).toContain("Entité inconnue");
		expect(list).toContain("inconnu<");
	});

	it("tells an empty journal from one that cannot be read", () => {
		expect(render({ events: [], hasFailed: false })).toContain(
			"Aucun événement",
		);
		const failed = render({ events: null, hasFailed: true });
		expect(failed).toContain("Historique indisponible");
		expect(failed).not.toContain("Aucun événement");
		const old = render({ events: [event()], hasFailed: true });
		expect(old).toContain("indisponible");
		expect(old).toContain("allumée");
	});
});
