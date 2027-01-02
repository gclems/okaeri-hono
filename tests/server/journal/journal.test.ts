import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Database, openDatabase } from "../../../server/db/database.ts";
import { journalEvents } from "../../../server/db/schema.ts";
import type { EntityState } from "../../../server/home/home-state.ts";
import { createHomeState } from "../../../server/home/home-state.ts";
import { type Journal, startJournal } from "../../../server/journal/journal.ts";
import {
	createJournalStore,
	type JournalStore,
} from "../../../server/journal/journal-store.ts";
import { entity, hueDevice, stateOf } from "../home/create-home.ts";
import { samples } from "../home/sample-home.ts";

const LAMP = "light.lampe";
const DOOR = "lock.porte";
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const START = "2027-01-15T12:00:00.000Z";

let database: Database;
let store: JournalStore;
let journals: Journal[];
const log = { info: vi.fn(), error: vi.fn() };

beforeEach(() => {
	vi.useFakeTimers({
		toFake: [
			"Date",
			"performance",
			"setTimeout",
			"clearTimeout",
			"setInterval",
			"clearInterval",
		],
	});
	vi.setSystemTime(START);
	database = openDatabase(":memory:");
	store = createJournalStore(database.queries);
	journals = [];
	log.info.mockClear();
	log.error.mockClear();
});

afterEach(() => {
	for (const journal of journals) journal.stop();
	database.close();
	vi.useRealTimers();
});

const wait = (ms: number) => vi.advanceTimersByTime(ms);
const lamp = (value: string, attributes = {}) =>
	stateOf(LAMP, value, attributes);
const door = (value: string, changedBy: string) =>
	stateOf(DOOR, value, { changed_by: changedBy, supported_features: 0 });

/** Every event, from the oldest. */
const events = () =>
	store
		.read({ limit: 1_000 })
		.toReversed()
		.map(({ id: _, ...event }) => event);
const valuesOf = (entityId: string) =>
	events()
		.filter((event) => event.entityId === entityId)
		.map(({ value }) => value);

/** A process, connected to a home with a lamp, a door and the weather. */
function start(
	states: EntityState[] = [],
	options: { store?: JournalStore } = {},
) {
	const home = createHomeState();
	const journal = startJournal({ home, store, log, ...options });
	journals.push(journal);
	const onUpdate = vi.fn();
	journal.subscribe(onUpdate);
	home.setDevices([
		hueDevice("lamp"),
		samples.door_lock.device,
		samples.weather.device,
	]);
	home.setEntities([
		entity(LAMP, "lamp"),
		entity(DOOR, "door"),
		entity("weather.ville", "weather"),
		entity("sensor.ville_temperature", "weather"),
		entity("sensor.ville_rain_chance", "weather"),
		entity("binary_sensor.seul", "nothing"),
	]);
	home.setStates(states);
	home.setConnected(true);
	wait(250);
	return {
		home,
		journal,
		onUpdate,
		/** Lasts one second, batch included. */
		set(...changes: EntityState[]) {
			for (const state of changes) home.setState(state);
			wait(1_000);
		},
	};
}

/** A store whose writes fail for as long as `reason` is set. */
function createFragileStore() {
	const failure: { reason: Error | null } = { reason: null };
	const attempts = vi.fn();
	return {
		failure,
		attempts,
		store: {
			...store,
			transaction: <Result>(run: () => Result) => {
				attempts();
				return store.transaction(() => {
					const result = run();
					// After the writes, which must all be undone.
					if (failure.reason) throw failure.reason;
					return result;
				});
			},
		},
	};
}

describe("same rules as Laravel", () => {
	it("records a light turning on with its brightness", () => {
		const { set, onUpdate } = start();
		set(lamp("on", { brightness: 255 }));
		expect(events()).toEqual([
			{
				entityId: LAMP,
				value: "on",
				attributes: { brightness: 255 },
				changes: ["value", "brightness"],
				at: "2027-01-15T12:00:00.250Z",
			},
		]);
		expect(onUpdate).toHaveBeenCalledExactlyOnceWith({
			type: "journal.updated",
		});
	});

	it("merges a brightness ramp into a single event with the final state", () => {
		const { set } = start();
		for (const brightness of [50, 100, 150, 200])
			set(lamp("on", { brightness }));
		expect(events()).toMatchObject([
			{ attributes: { brightness: 200 }, at: "2027-01-15T12:00:03.250Z" },
		]);
	});

	it("drops a transition that goes back to the previous state", () => {
		const { set } = start([lamp("off")]);
		wait(MINUTE);
		set(lamp("on", { brightness: 255 }));
		expect(valuesOf(LAMP)).toEqual(["off", "on"]);
		set(lamp("off"));
		expect(valuesOf(LAMP)).toEqual(["off"]);
		// The next one is compared to what remains, and is not merged with it.
		set(lamp("on"));
		expect(events()).toMatchObject([
			{ value: "off", at: "2027-01-15T12:00:00.000Z" },
			{ value: "on", changes: ["value"] },
		]);
	});

	it("records separate events 2 seconds apart, and not before", () => {
		const { home } = start([lamp("on")]);
		wait(1_749);
		home.setState(lamp("off"));
		expect(vi.getMockedSystemTime()?.toISOString()).toContain("12:00:01.999");
		wait(2_000);
		home.setState(lamp("on"));
		wait(250);
		expect(valuesOf(LAMP)).toEqual(["off", "on"]);
	});

	it("ignores changes of attributes that are not kept", () => {
		const { set, onUpdate } = start();
		set(lamp("on", { brightness: 255, linkquality: 10 }));
		wait(MINUTE);
		set(lamp("on", { brightness: 255, linkquality: 80 }));
		expect(events()).toMatchObject([{ attributes: { brightness: 255 } }]);
		expect(events()).toHaveLength(1);
		expect(onUpdate).toHaveBeenCalledOnce();
	});

	it("records a change of a kept attribute with the same value", () => {
		const { set } = start([lamp("on", { brightness: 255 })]);
		wait(MINUTE);
		set(lamp("on", { brightness: 100 }));
		expect(events()).toHaveLength(2);
	});

	it("T2: does not follow an entity of no recognized device", () => {
		const { set, onUpdate } = start();
		set(stateOf("binary_sensor.seul", "on", { device_class: "door" }));
		set(stateOf("sensor.unknown", "12"), stateOf("input_text.note", "secret"));
		expect(events()).toEqual([]);
		expect(onUpdate).not.toHaveBeenCalled();
	});

	it("keeps the value alone when its reader keeps no attribute", () => {
		start([
			stateOf("sensor.ville_rain_chance", "20", { unit_of_measurement: "%" }),
		]);
		expect(events()).toMatchObject([
			{ value: "20", attributes: {}, changes: ["value"] },
		]);
	});

	it("tells once about a batch of changes", () => {
		const { set, onUpdate } = start();
		set(
			lamp("on"),
			stateOf("sensor.ville_temperature", "19.5", {
				unit_of_measurement: "°C",
				attribution: "Météo-France",
			}),
		);
		expect(events()).toMatchObject([
			{ value: "on" },
			{ value: "19.5", attributes: { unit_of_measurement: "°C" } },
		]);
		expect(events()[1]?.attributes).not.toHaveProperty("attribution");
		expect(onUpdate).toHaveBeenCalledOnce();
	});

	it("records only the keys that changed since the previous event", () => {
		const { set } = start([lamp("on", { brightness: 255 })]);
		wait(MINUTE);
		set(lamp("on", { brightness: 100 }));
		wait(MINUTE);
		set(lamp("off", { brightness: 100 }));
		expect(events().map(({ changes }) => changes)).toEqual([
			["value", "brightness"],
			["brightness"],
			["value"],
		]);
	});

	it("records a removed attribute as changed", () => {
		const { set } = start([lamp("on", { brightness: 255 })]);
		wait(MINUTE);
		set(lamp("off"));
		expect(events().at(-1)?.changes).toEqual(["value", "brightness"]);
	});

	it("compares a merged burst to the state before it", () => {
		const { set } = start([lamp("off")]);
		wait(MINUTE);
		set(lamp("on", { brightness: 50 }));
		set(lamp("on", { brightness: 200 }));
		expect(events().map(({ changes }) => changes)).toEqual([
			["value"],
			["value", "brightness"],
		]);
	});

	it("records who changed the lock", () => {
		const { set } = start([door("locked", "Unspecified")]);
		wait(MINUTE);
		set(door("unlocked", "Keypad"));
		expect(events()).toMatchObject([
			{ value: "locked", attributes: { changed_by: "Unspecified" } },
			{ value: "unlocked", attributes: { changed_by: "Keypad" } },
		]);
		expect(events()[0]?.attributes).toEqual({ changed_by: "Unspecified" });
	});
});

it("merges within one batch as it does between two", () => {
	const { home } = start([lamp("off")]);
	wait(MINUTE);
	home.setState(lamp("on", { brightness: 10 }));
	home.setState(lamp("on", { brightness: 20 }));
	wait(250);
	expect(events()).toMatchObject([
		{ value: "off" },
		{ attributes: { brightness: 20 }, changes: ["value", "brightness"] },
	]);
	wait(MINUTE);
	home.setState(lamp("off"));
	home.setState(lamp("on", { brightness: 20 }));
	wait(250);
	expect(valuesOf(LAMP)).toEqual(["off", "on"]);
});

it("C8: an entity that goes and comes back leaves two events, or none", () => {
	const { set } = start([lamp("on", { brightness: 9 })]);
	wait(MINUTE);
	set(lamp("unavailable"));
	set(lamp("on", { brightness: 9 }));
	expect(valuesOf(LAMP)).toEqual(["on"]);
	wait(MINUTE);
	set(lamp("unavailable"));
	wait(MINUTE);
	set(lamp("unknown"));
	set(lamp("on", { brightness: 9 }));
	expect(events().map(({ value, changes }) => [value, changes])).toEqual([
		["on", ["value", "brightness"]],
		[null, ["value", "brightness"]],
		["on", ["value", "brightness"]],
	]);
});

describe("restart and reconnection", () => {
	it("compares with the last event, and dates a change when it is noticed", () => {
		start([lamp("off"), door("locked", "Keypad")]).journal.stop();
		// Right after: even then, it is not merged with what came before.
		wait(100);
		const { onUpdate } = start([lamp("on"), door("locked", "Keypad")]);
		expect(events()).toMatchObject([
			{ entityId: LAMP, value: "off" },
			{ entityId: DOOR, value: "locked" },
			{
				entityId: LAMP,
				value: "on",
				changes: ["value"],
				at: "2027-01-15T12:00:00.350Z",
			},
		]);
		expect(onUpdate).toHaveBeenCalledOnce();
	});

	it("says nothing when nothing changed meanwhile", () => {
		const states = [lamp("on", { rgb_color: [1, 2, 3] }), door("locked", "a")];
		start(states).journal.stop();
		const { onUpdate, home } = start(states);
		home.setConnected(false);
		wait(MINUTE);
		home.setConnected(true);
		wait(MINUTE);
		expect(events()).toHaveLength(2);
		expect(onUpdate).not.toHaveBeenCalled();
	});

	it("records nothing while disconnected, nor from a partial load", () => {
		const { home } = start([lamp("on"), door("locked", "Keypad")]);
		wait(MINUTE);
		home.setConnected(false);
		// Another connection, whose lists come one by one.
		home.setState(lamp("off"));
		home.setDevices([hueDevice("lamp")]);
		home.setStates([lamp("unavailable")]);
		wait(MINUTE);
		home.setDevices([hueDevice("lamp"), samples.door_lock.device]);
		home.setStates([lamp("off"), door("locked", "Keypad")]);
		wait(MINUTE);
		expect(events()).toHaveLength(2);
		home.setConnected(true);
		wait(250);
		expect(events().slice(2)).toMatchObject([
			{ entityId: LAMP, value: "off", at: "2027-01-15T12:03:00.250Z" },
		]);
	});
});

describe("C7: a database in error", () => {
	it("says it once, then saves what was waiting", () => {
		const { store: fragile, failure, attempts } = createFragileStore();
		const { home, set, onUpdate } = start([lamp("off")], { store: fragile });
		expect(onUpdate).toHaveBeenCalledOnce();
		const screen = vi.fn();
		home.subscribe(screen);
		wait(MINUTE);

		failure.reason = new Error("params: 45, 3, Keypad");
		attempts.mockClear();
		for (let index = 0; index < 60; index += 1) {
			set(lamp(index % 2 ? "off" : "on"), door("locked", "Keypad"));
			wait(4_000);
		}
		// The screens have seen everything, at once.
		expect(screen).toHaveBeenCalledTimes(61);
		expect(events()).toHaveLength(1);
		expect(log.error).toHaveBeenCalledOnce();
		expect(JSON.stringify(log.error.mock.calls)).not.toMatch(/45|Keypad/);
		// Five minutes of changes, and yet few attempts.
		expect(attempts.mock.calls.length).toBeLessThan(12);

		failure.reason = null;
		wait(MINUTE);
		expect(log.info).toHaveBeenCalledExactlyOnceWith("Journal saved again");
		expect(valuesOf(LAMP)).toHaveLength(61);
		expect(events()[1]).toMatchObject({ at: "2027-01-15T12:01:00.250Z" });
		expect(valuesOf(DOOR)).toEqual(["locked"]);
		expect(onUpdate).toHaveBeenCalledTimes(2);
		failure.reason = new Error("again");
		set(lamp("on"));
		expect(log.error).toHaveBeenCalledTimes(2);
	});

	it("starts without its table, and resumes once it is back", () => {
		const { queries } = database;
		queries.run("alter table journal_events rename to elsewhere");
		const { journal } = start([lamp("on")]);
		expect(log.error.mock.calls).toEqual([
			["Journal not saved", "no such table: journal_events (SQLITE_ERROR)"],
		]);
		expect(() => journal.read({ limit: 1 })).toThrow("Journal not read");
		queries.run("alter table elsewhere rename to journal_events");
		wait(10_000);
		expect(events()).toMatchObject([
			{ value: "on", at: "2027-01-15T12:00:00.000Z" },
		]);
	});

	it("keeps only the last states when the failure lasts", () => {
		const { store: fragile, failure } = createFragileStore();
		const { home } = start([door("locked", "Keypad")], { store: fragile });
		wait(MINUTE);
		failure.reason = new Error("full");
		home.setState(door("unlocked", "Keypad"));
		for (let index = 0; index < 5_000; index += 1) {
			home.setState(lamp("on", { brightness: index % 256 }));
		}
		home.setState(lamp("off"));
		failure.reason = null;
		wait(2 * MINUTE);
		expect(valuesOf(DOOR)).toEqual(["locked", "unlocked"]);
		expect(valuesOf(LAMP)).toEqual(["off"]);
	});

	it("keeps the order of the dates among the last states", () => {
		const { store: fragile, failure } = createFragileStore();
		const { home } = start([], { store: fragile });
		failure.reason = new Error("full");
		home.setState(lamp("on"));
		wait(1_000);
		home.setState(door("locked", "Keypad"));
		wait(1_000);
		// The last one goes beyond the limit: the lamp now comes after the door.
		for (let index = 0; index < 1_999; index += 1) {
			home.setState(lamp("on", { brightness: index % 256 }));
		}
		failure.reason = null;
		wait(2 * MINUTE);
		expect(events()).toMatchObject([
			{ entityId: DOOR, at: "2027-01-15T12:00:01.250Z" },
			{ entityId: LAMP, at: "2027-01-15T12:00:02.250Z" },
		]);
	});
});

it("writes after the screens, and never in the same turn", () => {
	const order: string[] = [];
	const { home } = start([lamp("off")], {
		store: {
			...store,
			transaction: (run) => {
				order.push("journal");
				return store.transaction(run);
			},
		},
	});
	order.length = 0;
	home.subscribe(() => order.push("screen"));
	home.setState(lamp("on"));
	expect(order).toEqual(["screen"]);
	wait(250);
	expect(order).toEqual(["screen", "journal"]);
});

it("saves what is pending when it stops, and nothing after", () => {
	const { home, journal } = start([lamp("off")]);
	wait(MINUTE);
	home.setState(lamp("on"));
	journal.stop();
	expect(valuesOf(LAMP)).toEqual(["off", "on"]);
	home.setState(lamp("off"));
	wait(MINUTE);
	expect(valuesOf(LAMP)).toEqual(["off", "on"]);
});

it("stops even when the database fails", () => {
	const { store: fragile, failure, attempts } = createFragileStore();
	const { home, journal } = start([], { store: fragile });
	failure.reason = new Error("full");
	home.setState(lamp("on"));
	attempts.mockClear();
	journal.stop();
	wait(10 * MINUTE);
	expect(attempts).toHaveBeenCalledOnce();
});

describe("purge", () => {
	const add = (value: string, at: number | string) =>
		store.add({
			entityId: LAMP,
			value,
			attributes: {},
			changes: ["value"],
			at: new Date(at).toISOString(),
		});

	it("forgets what is older than 7 days when it starts", () => {
		const now = Date.parse(START);
		add("old", now - 7 * DAY - 1);
		add("kept", now - 7 * DAY);
		add("recent", now);
		start();
		expect(valuesOf(LAMP)).toEqual(["kept", "recent"]);
	});

	it("does so every day at 3:00 in Paris, without a false event after", () => {
		const { set, home } = start([lamp("on"), door("locked", "Keypad")]);
		wait(DAY);
		set(door("unlocked", "Keypad"));
		// 2:59 in Paris, 7 days after the start and then some.
		wait(Date.parse("2027-01-23T01:59:00Z") - Date.now());
		expect(events()).toHaveLength(3);
		wait(2 * MINUTE);
		expect(events()).toMatchObject([{ entityId: DOOR, value: "unlocked" }]);

		home.setConnected(false);
		home.setConnected(true);
		set(lamp("on", { linkquality: 3 }));
		expect(events()).toHaveLength(1);
		set(lamp("off"));
		expect(events().at(-1)).toMatchObject({ value: "off", changes: ["value"] });
	});

	it("keeps all when no event is recent: the clock may be far ahead", () => {
		add("a", "2026-01-01T00:00:00Z");
		add("b", "2026-01-02T00:00:00Z");
		start();
		expect(valuesOf(LAMP)).toEqual(["a", "b"]);
	});

	it("goes by the order of recording for a date that cannot be right", () => {
		const now = Date.parse(START);
		add("old", now - 8 * DAY);
		add("from the future, long ago", now + 400 * DAY);
		add("kept", now - DAY);
		add("recent, with a clock far behind", "1970-01-01T00:00:00Z");
		start();
		expect(valuesOf(LAMP)).toEqual(["kept", "recent, with a clock far behind"]);
	});

	it("deletes nothing when the clock jumps ahead, then back", () => {
		const { set } = start([lamp("on")]);
		wait(MINUTE);
		vi.setSystemTime("2027-03-15T12:00:00Z");
		set(door("unlocked", "Keypad"));
		wait(MINUTE);
		expect(events()).toHaveLength(2);
		vi.setSystemTime("2027-01-15T12:03:00Z");
		wait(2 * MINUTE);
		expect(events()).toHaveLength(2);
	});

	it("tries again when it fails, and records meanwhile", () => {
		const fragile = { ...store, purge: vi.fn(store.purge) };
		fragile.purge.mockImplementationOnce(() => {
			throw new Error("busy");
		});
		start([lamp("on")], { store: fragile });
		expect(log.error).toHaveBeenCalledOnce();
		wait(2_000);
		expect(events()).toHaveLength(1);
		expect(fragile.purge).toHaveBeenCalledTimes(2);
		expect(log.info).toHaveBeenCalledWith("Journal saved again");
	});
});

it("does not merge, nor change the order, when the clock goes back", () => {
	const { set } = start([lamp("off")]);
	wait(MINUTE);
	vi.setSystemTime("2027-01-15T11:59:59.500Z");
	set(lamp("on"));
	wait(MINUTE);
	// By the clock, this is the very instant of the previous event.
	vi.setSystemTime("2027-01-15T11:59:59.500Z");
	set(lamp("off"));
	expect(valuesOf(LAMP)).toEqual(["off", "on", "off"]);
});

it("finds the latest event of an entity without reading the others", () => {
	const plan = database.queries.all(
		"explain query plan select * from journal_events where entity_id = 'a' order by id desc limit 1",
	) as { detail: string }[];
	expect(plan.map(({ detail }) => detail)).toEqual([
		"SEARCH journal_events USING INDEX journal_events_entity_id (entity_id=?)",
	]);
	expect(database.queries.select().from(journalEvents).all()).toEqual([]);
});
