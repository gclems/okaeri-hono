import type { HomeStore } from "../../live/home-store.ts";

/** What is wrong, if anything. The server comes first: it hides the rest. */
export function connectionMessage({
	link,
	isLoaded,
	isHomeAssistantConnected,
}: Pick<HomeStore, "link" | "isLoaded" | "isHomeAssistantConnected">):
	| string
	| null {
	if (link === "connecting") return null;
	if (link === "lost") {
		return isLoaded
			? "Connexion au serveur perdue. Dernier état connu affiché."
			: "Le serveur Okaeri ne répond pas. Nouvel essai en cours.";
	}
	return isHomeAssistantConnected
		? null
		: "Home Assistant est déconnecté. Dernier état connu affiché.";
}
