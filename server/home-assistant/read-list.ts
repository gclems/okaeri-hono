import type { Log } from "../lib/log.ts";
import { answerWithin, type Connection } from "./connection.ts";
import { type List, parseList } from "./messages.ts";

type Options = {
	connection: Connection;
	log: Log;
	timeoutMs: number;
	signal: AbortSignal;
};

/** Asks Home Assistant for a whole list. Malformed items are logged and left out. */
export async function readList<Item>(
	{ connection, log, timeoutMs, signal }: Options,
	{ name, command, item }: List<Item>,
): Promise<Item[]> {
	const answer = await answerWithin(
		connection.sendMessagePromise({ type: command }),
		timeoutMs,
		signal,
	);
	const { items, rejected } = parseList(item, answer);
	if (rejected.length > 0) {
		log.error("Malformed Home Assistant items ignored", rejected[0], {
			list: name,
			ignored: rejected.length,
		});
	}
	return items;
}
