import { expect, it } from "vitest";
import type { LightBulb } from "#shared/devices.ts";
import { applyMessage, selectCanCommand, useHomeStore } from "./home-store.ts";

const bulb = (id: string, isOn: boolean | null = true): LightBulb => ({
	type: "light_bulb",
	id,
	name: id,
	roomId: "salon",
	light: {
		entityId: `light.${id}`,
		isOn,
		brightness: null,
		color: null,
		supportsColor: null,
	},
});

const salon = { id: "salon", name: "Salon" };

const initial = {
	...useHomeStore.getInitialState(),
	...applyMessage(useHomeStore.getInitialState(), {
		type: "snapshot",
		buildId: "one",
		home: { connected: true, rooms: [salon], devices: [bulb("a"), bulb("b")] },
		sun: [],
		network: { isConfigured: true, rate: null },
	}),
};

it("F4: a snapshot replaces everything", () => {
	expect(
		applyMessage(
			initial,
			{
				type: "snapshot",
				buildId: "one",
				home: { connected: false, rooms: [], devices: [bulb("c")] },
				sun: [],
				network: { isConfigured: false, rate: null },
			},
			1_234,
		),
	).toEqual({
		isLoaded: true,
		isHomeAssistantConnected: false,
		rooms: [],
		devices: new Map([["c", bulb("c")]]),
		sunPhases: [],
		network: { isConfigured: false, rate: null, receivedAt: 1_234 },
		journalRevision: 2,
	});
});

it("updates, adds and removes one device, and keeps the others as they are", () => {
	const updated = applyMessage(initial, {
		type: "device.updated",
		device: bulb("b", false),
	});
	expect(Object.keys(updated)).toEqual(["devices"]);
	expect(updated.devices?.get("a")).toBe(initial.devices.get("a"));
	expect(updated.devices?.get("b")).toEqual(bulb("b", false));
	expect(initial.devices.get("b")).toEqual(bulb("b"));

	const removed = applyMessage(initial, {
		type: "device.removed",
		deviceId: "a",
	});
	expect([...(removed.devices?.keys() ?? [])]).toEqual(["b"]);
});

it("keeps the last state while Home Assistant is away", () => {
	expect(
		applyMessage(initial, { type: "home-assistant.status", connected: false }),
	).toEqual({ isHomeAssistantConnected: false });
	expect(applyMessage(initial, { type: "rooms.updated", rooms: [] })).toEqual({
		rooms: [],
	});
});

it("accepts commands only when both links work", () => {
	const ready = { ...initial, link: "open" as const };
	expect(selectCanCommand(ready)).toBe(true);
	expect(selectCanCommand({ ...ready, link: "lost" })).toBe(false);
	expect(selectCanCommand({ ...ready, isLoaded: false })).toBe(false);
	expect(selectCanCommand({ ...ready, isHomeAssistantConnected: false })).toBe(
		false,
	);
});

it("keeps the sun, and nothing else changes with it", () => {
	const phases = [
		{
			date: "2027-01-15",
			sunrise: null,
			sunset: null,
			solarNoon: null,
			solarMidnight: null,
		},
	];
	expect(applyMessage(initial, { type: "sun.updated", phases })).toEqual({
		sunPhases: phases,
	});
});

it("keeps the last rate and when it came, and nothing else changes with it", () => {
	const network = {
		isConfigured: true,
		rate: {
			download: 8_000,
			upload: 800,
			averageDownload: 4_000,
			averageUpload: 400,
			coveredMs: 2_000,
			ageMs: 0,
		},
	};
	expect(
		applyMessage(initial, { type: "network.updated", network }, 5_000),
	).toEqual({ network: { ...network, receivedAt: 5_000 } });
});

it("tells that the journal may have changed, without touching the home", () => {
	expect(applyMessage(initial, { type: "journal.updated" })).toEqual({
		journalRevision: initial.journalRevision + 1,
	});
});
