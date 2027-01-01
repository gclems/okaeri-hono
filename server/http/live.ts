import type { HttpBindings } from "@hono/node-server";
import type { Context } from "hono";
import {
	HEARTBEAT_EVENT,
	HEARTBEAT_INTERVAL_MS,
	type LiveMessage,
} from "#shared/live-messages.ts";
import type { HomeState } from "../home/home-state.ts";
import type { Journal } from "../journal/journal.ts";
import type { Sun } from "../sun/sun.ts";
import type { Network } from "../unifi/network.ts";

export type LiveOptions = {
	home: Pick<HomeState, "snapshot" | "subscribe">;
	sun: Pick<Sun, "phases" | "subscribe">;
	network: Pick<Network, "state" | "subscribe">;
	journal: Pick<Journal, "subscribe">;
	/** Version of the running build: a screen that loaded another one reloads. */
	buildId: string;
	/** Aborted when the server stops: streams would otherwise hold it back. */
	stopping: AbortSignal;
	onError: (message: string, error: unknown) => void;
	heartbeatMs?: number;
	maxPendingBytes?: number;
};

/** A snapshot weighs a few kilobytes: only a frozen screen reaches this. */
const MAX_PENDING_BYTES = 1024 * 1024;

const headers = {
	"Content-Type": "text/event-stream; charset=utf-8",
	// A proxy must neither keep, compress nor hold back the stream.
	"Cache-Control": "no-store, no-transform",
	"X-Accel-Buffering": "no",
};

const encoder = new TextEncoder();
const heartbeat = encoder.encode(`event: ${HEARTBEAT_EVENT}\ndata: {}\n\n`);
const encode = (message: LiveMessage) =>
	encoder.encode(`data: ${JSON.stringify(message)}\n\n`);

/** Streams the home to one screen: a full snapshot first, then changes (F4). */
export function createLiveHandler(options: LiveOptions) {
	return (c: Context): Response => {
		if (options.stopping.aborted) return c.body(null, 503);
		// Nobody would read, nor close, the stream of a HEAD request.
		if (c.req.raw.method === "HEAD") return c.body(null, 200, headers);
		// Absent when a test calls the application without a server.
		const { outgoing } = (c.env ?? {}) as Partial<HttpBindings>;
		const stream = openStream(options, outgoing && (() => outgoing.destroy()));
		return c.body(stream, 200, headers);
	};
}

function openStream(
	{
		home,
		sun,
		network,
		journal,
		buildId,
		stopping,
		onError,
		heartbeatMs = HEARTBEAT_INTERVAL_MS,
		maxPendingBytes = MAX_PENDING_BYTES,
	}: LiveOptions,
	/** Closes the socket. An error in the stream would be logged as a failure. */
	disconnect: (() => void) | undefined,
): ReadableStream<Uint8Array> {
	let release = () => {};

	return new ReadableStream<Uint8Array>(
		{
			start(controller) {
				/** Ends at once: a clean end would wait for what is pending. */
				const cut = (reason: string) => {
					release();
					if (disconnect) disconnect();
					else controller.error(new Error(reason));
				};
				const send = (chunk: Uint8Array) => {
					controller.enqueue(chunk);
					if ((controller.desiredSize ?? 0) > 0) return;
					cut("Screen too slow");
					onError("Screen disconnected", "It no longer reads its stream");
				};

				const onStopping = () => cut("Okaeri is stopping");
				const timer = setInterval(() => send(heartbeat), heartbeatMs);
				stopping.addEventListener("abort", onStopping);
				// In the same tick as the snapshot, so that no change is missed.
				const follow = (change: LiveMessage) => send(encode(change));
				const unsubscribers = [home, sun, network, journal].map(
					({ subscribe }) => subscribe(follow),
				);
				release = () => {
					clearInterval(timer);
					stopping.removeEventListener("abort", onStopping);
					for (const unsubscribe of unsubscribers) unsubscribe();
				};
				send(
					encode({
						type: "snapshot",
						buildId,
						home: home.snapshot(),
						sun: sun.phases(),
						network: network.state(),
					}),
				);
			},
			cancel: () => release(),
		},
		new ByteLengthQueuingStrategy({ highWaterMark: maxPendingBytes }),
	);
}
