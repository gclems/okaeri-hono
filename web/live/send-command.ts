import type { z } from "zod";
import {
	api,
	type CommandError,
	type CommandFailure,
	commandError,
} from "#shared/api.ts";

type CommandName = Exclude<keyof typeof api, "live" | "journal" | "wifiQrCode">;
type Body<Name extends CommandName> = z.input<(typeof api)[Name]["body"]>;

/** Longer than the server takes to give up, waiting and answer included. */
const TIMEOUT_MS = 25_000;

/**
 * Sends a command once, and never again (F10). Answers null when it is accepted:
 * the new state then comes through the stream. Never rejects.
 */
export async function sendCommand<Name extends CommandName>(
	name: Name,
	id: string | null,
	body: Body<Name>,
	request: typeof fetch = fetch,
): Promise<CommandError | null> {
	const { method, path } = api[name];
	try {
		const response = await request(
			path.replace(":id", encodeURIComponent(id ?? "")),
			{
				method,
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
				signal: AbortSignal.timeout(TIMEOUT_MS),
			},
		);
		if (response.status === 202) return null;
		return commandError.parse(await response.json());
	} catch {
		// The server may have received it, so nothing says that it failed.
		return { error: "unconfirmed" };
	}
}

const messages: Record<CommandFailure, string> = {
	forbidden: "Demande refusée : cette page vient d’une autre adresse.",
	invalid: "Okaeri n’accepte pas cette demande.",
	refused: "Home Assistant a refusé la demande.",
	disconnected: "Home Assistant est déconnecté : rien n’a été envoyé.",
	busy: "Home Assistant est occupé : rien n’a été envoyé. Réessayez.",
	unconfirmed: "Demande non confirmée : aucune réponse à temps.",
};

/** In French, for the person who gave the command. */
export const describeFailure = (error: CommandFailure): string =>
	messages[error];
