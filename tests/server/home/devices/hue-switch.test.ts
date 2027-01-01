import { expect, it } from "vitest";
import { projectSample, projectSilent } from "./project-sample.ts";

const expected = {
	dimmer: {
		type: "switch",
		id: "dimmer",
		name: "Variateur du salon",
		roomId: "salon",
		battery: 18,
	},
	button: {
		type: "switch",
		id: "button",
		name: "Bouton de l’entrée",
		roomId: "entree",
		battery: 5,
	},
};

it.each(["dimmer", "button"] as const)("describes a Hue %s", (name) => {
	expect(projectSample(name)).toEqual(expected[name]);
	expect(projectSample(name, { duplicate: "_2" })).toEqual(expected[name]);
});

it.each(["dimmer", "button"] as const)(
	"C8: shows a Hue %s whose battery is not known",
	(name) => {
		const unknown = { ...expected[name], battery: null };
		expect(projectSilent(name, "unavailable")).toEqual(unknown);
		expect(projectSample(name, { missing: ["_batterie"] })).toEqual(unknown);
	},
);

it.each([{ manufacturer: "Philips" }, { model: "RDM001" }])(
	"ignores another device: %j",
	(other) => {
		expect(projectSample("dimmer", other)).toBeNull();
	},
);
