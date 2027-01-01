/**
 * Writes an anonymised description of the home to the standard output, to help
 * write tests. It must stay private, and out of the repository. Reads only, and logs to the error output.
 */
import { readConfig } from "../config.ts";
import { log } from "../lib/log.ts";
import { anonymise } from "./anonymise.ts";
import { openConnection } from "./connection.ts";
import { lists } from "./messages.ts";
import { readList } from "./read-list.ts";
import { defaultTimings } from "./timings.ts";

const { connectTimeoutMs, answerTimeoutMs } = defaultTimings;

async function capture(): Promise<string> {
	const { homeAssistant } = readConfig(process.env);
	const lost = new AbortController();
	const connection = await openConnection(
		homeAssistant,
		connectTimeoutMs,
		lost.signal,
	);
	connection.addEventListener("disconnected", () => {
		connection.close();
		lost.abort(new Error("Home Assistant connection lost"));
	});

	const source = {
		connection,
		log,
		timeoutMs: answerTimeoutMs,
		signal: lost.signal,
	};
	try {
		const [rooms, devices, entities, states] = await Promise.all([
			readList(source, lists.rooms),
			readList(source, lists.devices),
			readList(source, lists.entities),
			readList(source, lists.states),
		]);
		return JSON.stringify(
			anonymise({ rooms, devices, entities, states }),
			null,
			"\t",
		);
	} finally {
		connection.close();
	}
}

try {
	const result = await capture();
	// Exits once everything is written, without waiting for the socket to close.
	process.stdout.write(`${result}\n`, () => process.exit(0));
} catch (error) {
	log.error("Capture failed", error);
	process.exit(1);
}
