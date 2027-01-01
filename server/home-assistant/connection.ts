import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { Socket } from "node:net";
import {
	type Connection,
	createConnection,
	type HaWebSocket,
} from "home-assistant-js-websocket";
import { z } from "zod";

export type { Connection };

export type Credentials = {
	/** Full address of the WebSocket API. */
	url: string;
	/** Long-lived access token. */
	token: string;
};

/** Home Assistant answered, and refused the token. */
export class RefusedTokenError extends Error {
	constructor() {
		super("Home Assistant refused the token");
	}
}

const handshake = z.object({
	type: z.string(),
	ha_version: z.string().optional(),
});

/**
 * Opens a socket and authenticates. The library's own version can wait forever
 * for the authentication answer, and cannot be interrupted.
 */
function openSocket(
	{ url, token }: Credentials,
	timeoutMs: number,
	signal: AbortSignal,
): Promise<HaWebSocket> {
	signal.throwIfAborted();
	const socket = new WebSocket(url);
	const listeners = new AbortController();
	const options = { signal: listeners.signal };
	const failureCode = watchFailureCode(url, listeners.signal);
	const networkSocket = watchNetworkSocket(url, listeners.signal);

	return new Promise<HaWebSocket>((resolve, reject) => {
		const fail = (error: unknown) => {
			reject(error);
			socket.close();
		};
		const timer = setTimeout(
			() => fail(new Error("Home Assistant did not answer in time")),
			timeoutMs,
		);
		listeners.signal.addEventListener("abort", () => clearTimeout(timer));
		signal.addEventListener("abort", () => fail(signal.reason), options);
		const unreachable = () =>
			fail(
				new Error(
					`Home Assistant is unreachable or closed the connection${failureCode()}`,
				),
			);
		socket.addEventListener("error", unreachable, options);
		socket.addEventListener("close", unreachable, options);
		socket.addEventListener(
			"open",
			() => socket.send(JSON.stringify({ type: "auth", access_token: token })),
			options,
		);
		socket.addEventListener(
			"message",
			({ data }) => {
				const message = readHandshake(data);
				if (message?.type === "auth_ok") {
					const haVersion = message.ha_version ?? "";
					const network = networkSocket();
					if (network) networkSockets.set(socket, network);
					resolve(Object.assign(socket, { haVersion }));
				} else if (message?.type === "auth_invalid") {
					fail(new RefusedTokenError());
				} else if (message?.type !== "auth_required") {
					fail(new Error("Home Assistant sent an unexpected message"));
				}
			},
			options,
		);
	}).finally(() => listeners.abort());
}

const connectFailure = z.object({
	connectParams: z.object({ hostname: z.string(), port: z.string() }),
	error: z.object({ code: z.string() }),
});

/**
 * A WebSocket hides why it failed, and a bad certificate would look like an
 * absent server. Node tells on this channel, for every connection it opens.
 */
function watchFailureCode(url: string, signal: AbortSignal): () => string {
	const channel = "undici:client:connectError";
	const { hostname, port } = new URL(url);
	let code = "";
	const onFailure = (message: unknown) => {
		const failure = connectFailure.safeParse(message);
		if (!failure.success) return;
		const { connectParams, error } = failure.data;
		if (connectParams.hostname === hostname && connectParams.port === port) {
			code = ` (${error.code})`;
		}
	};
	subscribe(channel, onFailure);
	signal.addEventListener("abort", () => unsubscribe(channel, onFailure));
	return () => code;
}

const connected = z.object({
	connectParams: z.object({ hostname: z.string(), port: z.string() }),
	socket: z.instanceof(Socket),
});

/** What carries each WebSocket, which hides it. Node tells in the same way. */
const networkSockets = new WeakMap<object, Socket>();

function watchNetworkSocket(
	url: string,
	signal: AbortSignal,
): () => Socket | null {
	const channel = "undici:client:connected";
	const { hostname, port } = new URL(url);
	let network: Socket | null = null;
	const onConnected = (message: unknown) => {
		const { data } = connected.safeParse(message);
		if (
			data?.connectParams.hostname === hostname &&
			data.connectParams.port === port
		) {
			network = data.socket;
		}
	};
	subscribe(channel, onConnected);
	signal.addEventListener("abort", () => unsubscribe(channel, onConnected));
	return () => network;
}

/**
 * Closes a connection, and drops what has not left yet. After a network cut, a
 * normal close lets the system go on trying for minutes, and deliver a command
 * long after it was given (F10). Node cannot do so for an encrypted connection,
 * which is only closed.
 */
export function closeForGood(connection: Connection): void {
	const network = connection.socket && networkSockets.get(connection.socket);
	connection.close();
	if (!network || network.destroyed) return;
	if (network.constructor === Socket) network.resetAndDestroy();
	else network.destroy();
}

function readHandshake(data: unknown): z.infer<typeof handshake> | null {
	try {
		return handshake.parse(JSON.parse(String(data)));
	} catch {
		return null;
	}
}

/**
 * Opens one authenticated connection, or fails. The caller must close it as soon
 * as it is lost: the library would otherwise reconnect on its own, and give up
 * for good on a refused token.
 */
export function openConnection(
	credentials: Credentials,
	timeoutMs: number,
	signal: AbortSignal,
): Promise<Connection> {
	return createConnection({
		setupRetry: 0,
		createSocket: () => openSocket(credentials, timeoutMs, signal),
	});
}

/** Waits for an answer, but never past a delay nor the end of the connection. */
export function answerWithin<Answer>(
	answer: Promise<Answer>,
	timeoutMs: number,
	signal: AbortSignal,
): Promise<Answer> {
	return new Promise((resolve, reject) => {
		const settled = new AbortController();
		const settle = (action: () => void) => {
			settled.abort();
			clearTimeout(timer);
			action();
		};
		const timer = setTimeout(
			() =>
				settle(() =>
					reject(new Error("Home Assistant did not answer in time")),
				),
			timeoutMs,
		);
		const onAbort = () => settle(() => reject(signal.reason));
		signal.addEventListener("abort", onAbort, { signal: settled.signal });
		answer.then(
			(value) => settle(() => resolve(value)),
			(error) => settle(() => reject(toError(error))),
		);
		if (signal.aborted) onAbort();
	});
}

/** The library rejects with plain objects or bare numbers. */
function toError(error: unknown): Error {
	if (error instanceof Error) return error;
	const refusal = z
		.object({ code: z.union([z.string(), z.number()]), message: z.string() })
		.safeParse(error);
	return new Error(
		refusal.success
			? `Home Assistant refused: ${refusal.data.message} (${refusal.data.code})`
			: "Home Assistant connection lost",
	);
}
