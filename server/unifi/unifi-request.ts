import { once } from "node:events";
import type { IncomingMessage } from "node:http";
import { request } from "node:https";

export type UnifiOptions = {
	/** Of the console, without a final slash. */
	url: string;
	apiKey: string;
	timeouts?: typeof defaultTimeouts;
	maxBytes?: number;
};

/** The same as the Laravel version. */
const defaultTimeouts = { connectMs: 3_000, totalMs: 5_000 };
/** Lists of a home weigh some kilobytes. */
const MAX_BYTES = 1024 * 1024;

/** The console answered, but not with what was asked. */
export class UnifiAnswerError extends Error {
	/** Null when the answer itself cannot be read. */
	status: number | null;

	constructor(message: string, status: number | null = null) {
		super(message);
		this.status = status;
	}
}

/**
 * Asks the console, and nobody else: redirects are not followed, so that the key
 * never leaves for another host. No error tells the key nor the address.
 */
export function createUnifiRequest({
	url,
	apiKey,
	timeouts = defaultTimeouts,
	maxBytes = MAX_BYTES,
}: UnifiOptions) {
	return async function ask(
		path: string,
		signal: AbortSignal,
	): Promise<string> {
		signal.throwIfAborted();
		const sent = request(`${url}/proxy/network/integrations/v1${path}`, {
			headers: { "X-API-Key": apiKey, Accept: "application/json" },
			// The console signs its own certificate. Only this request accepts it: it
			// has its own connection, which no other code can use.
			rejectUnauthorized: false,
			agent: false,
			signal,
		});
		let isLate = false;
		const giveUp = () => {
			isLate = true;
			sent.destroy();
		};
		const connecting = setTimeout(giveUp, timeouts.connectMs);
		const answering = setTimeout(giveUp, timeouts.totalMs);
		sent.once("socket", (socket) =>
			socket.once("secureConnect", () => clearTimeout(connecting)),
		);
		// Once the answer has begun, reading it fails as well, and says enough.
		sent.on("error", () => {});
		sent.end();
		try {
			const [response] = (await once(sent, "response")) as [IncomingMessage];
			if (response.statusCode !== 200) {
				throw new UnifiAnswerError(
					`UniFi answered ${response.statusCode}`,
					response.statusCode,
				);
			}
			const chunks: Buffer[] = [];
			let size = 0;
			for await (const chunk of response as AsyncIterable<Buffer>) {
				size += chunk.length;
				if (size > maxBytes) {
					throw new UnifiAnswerError("UniFi sent too long an answer");
				}
				chunks.push(chunk);
			}
			return Buffer.concat(chunks).toString();
		} catch (error) {
			if (error instanceof UnifiAnswerError) throw error;
			const reason = isLate ? "TimeoutError" : codeOf(error);
			throw new Error(`UniFi is unreachable (${reason})`);
		} finally {
			clearTimeout(connecting);
			clearTimeout(answering);
			sent.destroy();
		}
	};
}

/** The message of a network failure holds the address: its code does not. */
function codeOf(error: unknown): string {
	return error instanceof Error && "code" in error
		? String(error.code)
		: "Unknown error";
}
