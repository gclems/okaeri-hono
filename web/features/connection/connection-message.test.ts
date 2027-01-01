import { expect, it } from "vitest";
import { connectionMessage } from "./connection-message.ts";

it.each([
	["connecting", false, false, null],
	["open", true, true, null],
	["open", true, false, "Home Assistant est déconnecté"],
	["lost", true, true, "Connexion au serveur perdue"],
	["lost", true, false, "Connexion au serveur perdue"],
	["lost", false, false, "Le serveur Okaeri ne répond pas"],
] as const)(
	"link %s, loaded %s, Home Assistant %s: %s",
	(link, isLoaded, isHomeAssistantConnected, expected) => {
		const message = connectionMessage({
			link,
			isLoaded,
			isHomeAssistantConnected,
		});
		if (expected === null) expect(message).toBeNull();
		else expect(message).toContain(expected);
	},
);
