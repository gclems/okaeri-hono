import { once } from "node:events";
import { type IncomingMessage, request as requestHttp } from "node:http";
import { request as requestHttps } from "node:https";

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

/** The console did not answer, or not to the end. */
export class UnifiUnreachableError extends Error {
	isTimeout: boolean;

	constructor(reason: string, isTimeout: boolean) {
		super(`UniFi is unreachable (${reason})`);
		this.isTimeout = isTimeout;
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
		const address = `${url}/proxy/network/integrations/v1${path}`;
		const options = {
			headers: { "X-API-Key": apiKey, Accept: "application/json" },
			// A connection of its own, which no other code can use.
			agent: false,
			signal,
		};
		const isSecure = new URL(address).protocol === "https:";
		const sent = isSecure
			? // The console signs its own certificate: only this request accepts it.
				requestHttps(address, { ...options, rejectUnauthorized: false })
			: requestHttp(address, options);
		// Settles the request whatever Node emits: waiting for ever would hold back
		// all the next ones.
		const { promise: failure, reject: fail } = Promise.withResolvers<never>();
		// Nobody listens anymore once the answer is read.
		failure.catch(() => {});
		const giveUp = () => fail(new UnifiUnreachableError("TimeoutError", true));
		const connecting = setTimeout(giveUp, timeouts.connectMs);
		const answering = setTimeout(giveUp, timeouts.totalMs);
		sent.once("socket", (socket) =>
			socket.once(isSecure ? "secureConnect" : "connect", () =>
				clearTimeout(connecting),
			),
		);
		let hasAnswered = false;
		sent.once("response", () => {
			hasAnswered = true;
		});
		sent.on("error", fail);
		// Alone after a status such as 101. Later than the errors, which say more.
		sent.on("close", () => {
			if (!hasAnswered) fail(new UnifiUnreachableError("no answer", false));
		});
		sent.end();

		async function read(): Promise<string> {
			const [response] = (await once(sent, "response")) as [IncomingMessage];
			if (response.statusCode !== 200) {
				const { statusCode: status = 0 } = response;
				const isRedirect = status >= 300 && status < 400;
				throw new UnifiAnswerError(
					`UniFi answered ${status}${isRedirect ? ", a redirect that is not followed: check UNIFY_URL" : ""}`,
					status,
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
		}

		try {
			return await Promise.race([read(), failure]);
		} catch (error) {
			const isKnown =
				error instanceof UnifiAnswerError ||
				error instanceof UnifiUnreachableError;
			throw isKnown ? error : new UnifiUnreachableError(codeOf(error), false);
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
