import { expect, it } from "vitest";
import { shallow } from "zustand/shallow";
import type { LightBulb } from "#shared/devices.ts";
import {
	countOn,
	describeBulb,
	describeTurnOffFailure,
	isRoomOn,
	selectBulbs,
	selectLitRooms,
} from "./lighting.ts";

const bulb = (
	id: string,
	roomId: string | null,
	isOn: boolean | null,
	brightness: number | null = null,
): LightBulb => ({
	type: "light_bulb",
	id,
	name: `Lampe ${id}`,
	roomId,
	light: {
		entityId: `light.${id}`,
		isOn,
		brightness,
		color: null,
		supportsColor: null,
	},
});

const home = (...bulbs: LightBulb[]) => ({
	rooms: [
		{ id: "salon", name: "Salon" },
		{ id: "cave", name: "Cave" },
		{ id: "entree", name: "Entrée" },
		{ id: "cellier", name: "Cellier" },
	],
	devices: new Map(bulbs.map((item) => [item.id, item])),
});

it("lists rooms with bulbs, and bulbs, by name", () => {
	const state = home(
		bulb("10", "salon", true),
		bulb("2", "salon", true),
		bulb("3", "entree", true),
		bulb("4", null, true),
	);
	expect(selectLitRooms(state).map(({ name }) => name)).toEqual([
		"Entrée",
		"Salon",
	]);
	expect(selectBulbs("salon")(state).map(({ id }) => id)).toEqual(["2", "10"]);
});

it("renders only the room whose bulb changes", () => {
	const before = home(bulb("1", "salon", true), bulb("2", "entree", true));
	const after = {
		...before,
		devices: new Map(before.devices).set("2", bulb("2", "entree", false)),
	};
	const isSame = <T>(select: (state: typeof before) => T) =>
		shallow(select(before), select(after));
	expect(isSame(selectLitRooms)).toBe(true);
	expect(isSame(selectBulbs("salon"))).toBe(true);
	expect(isSame(selectBulbs("entree"))).toBe(false);
});

it("C8: does not take an unknown bulb for one that is off", () => {
	const on = bulb("1", "salon", true);
	const off = bulb("2", "salon", false);
	const unknown = bulb("3", "salon", null);
	expect(countOn([on, off, unknown])).toBe(1);
	expect(countOn([off, off])).toBe(0);
	expect(countOn([off, unknown])).toBeNull();
});

it.each([
	[true, 0.504, "50%", "Lampe a : allumée, 50 %"],
	[true, 0.001, "1%", "Lampe a : allumée, 1 %"],
	[true, null, "–", "Lampe a : allumée, luminosité inconnue"],
	[false, null, "0%", "Lampe a : éteinte"],
	[null, null, "–", "Lampe a : injoignable"],
])(
	"describes a bulb (on: %s, brightness: %s) as %s",
	(isOn, brightness, short, full) => {
		expect(describeBulb(bulb("a", "salon", isOn, brightness))).toEqual({
			short,
			full,
		});
	},
);

it("C8: shows no switch for a room that cannot be reached", () => {
	const on = bulb("1", "salon", true);
	const off = bulb("2", "salon", false);
	const unknown = bulb("3", "salon", null);
	expect(isRoomOn([unknown, unknown])).toBeNull();
	// One unplugged bulb must not prevent from using the others.
	expect(isRoomOn([off, unknown])).toBe(false);
	expect(isRoomOn([on, off, unknown])).toBe(true);
});

it("names the rooms that are not known to be off", () => {
	const { rooms } = home();
	expect(
		describeTurnOffFailure(
			{
				error: "unconfirmed",
				rooms: [
					{ roomId: "salon", error: "busy" },
					{ roomId: "cave", error: "refused" },
					{ roomId: "entree", error: "busy" },
				],
			},
			rooms,
		),
	).toBe(
		"Salon, Entrée : non envoyé, Home Assistant occupé. Cave : refusé par Home Assistant.",
	);
	expect(describeTurnOffFailure({ error: "disconnected" }, rooms)).toContain(
		"rien n’a été envoyé",
	);
});
