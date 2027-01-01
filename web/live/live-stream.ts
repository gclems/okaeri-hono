import { z } from "zod";
import {
	HEARTBEAT_EVENT,
	HEARTBEAT_INTERVAL_MS,
	type LiveMessage,
	liveMessage,
} from "#shared/live-messages.ts";

/** "connecting" only before the first answer. */
export type Link = "connecting" | "open" | "lost";

export type LiveStreamOptions = {
	openSource: () => EventTarget & Pick<EventSource, "close">;
	/** Returns true when the page is about to reload: the stream then ends. */
	isReloading: (serverBuildId: string) => boolean;
	onMessage: (message: LiveMessage) => void;
	onLink: (link: Link) => void;
};

export type LiveStream = {
	/** To be called when the device may have slept: starts again at once. */
	wake: () => void;
	stop: () => void;
};

const ANSWER_TIMEOUT_MS = 10_000;
/** Two heartbeats are missing, with some margin. */
const SILENCE_MS = 2 * HEARTBEAT_INTERVAL_MS + 5_000;
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 15_000;
/** Waking up fires several events in a row. */
const WAKE_INTERVAL_MS = 1_000;

// Read before the rest: another build may describe the home differently.
const announcedBuild = z.object({
	type: z.literal("snapshot"),
	buildId: z.string(),
});

/**
 * Keeps one stream open for as long as the page lives. The browser retries on its
 * own, but neither notices a dead connection nor gives up on a closed one.
 */
export function followServer({
	openSource,
	isReloading,
	onMessage,
	onLink,
}: LiveStreamOptions): LiveStream {
	let source: ReturnType<typeof openSource> | null = null;
	/** Either the end of the patience, or the next attempt. */
	let timer: ReturnType<typeof setTimeout> | undefined;
	let failures = 0;
	let openedAt = 0;
	let heardAt = 0;

	function close(): void {
		clearTimeout(timer);
		source?.close();
		source = null;
	}

	function fail(): void {
		close();
		onLink("lost");
		timer = setTimeout(
			open,
			Math.min(RETRY_MAX_MS, RETRY_MIN_MS * 2 ** failures),
		);
		failures += 1;
	}

	function waitFor(delayMs: number): void {
		clearTimeout(timer);
		timer = setTimeout(fail, delayMs);
	}

	function open(): void {
		close();
		const opened = openSource();
		source = opened;
		openedAt = Date.now();
		waitFor(ANSWER_TIMEOUT_MS);

		const on = (name: string, listener: (event: Event) => void) =>
			opened.addEventListener(name, (event) => {
				// A replaced source may still have something to say.
				if (source === opened) listener(event);
			});
		on("error", fail);
		on("message", (event) => receive((event as MessageEvent).data));
		on(HEARTBEAT_EVENT, () => {
			heard();
			// Only a stream that lasts proves that the server is well.
			failures = 0;
		});
	}

	function heard(): void {
		heardAt = Date.now();
		waitFor(SILENCE_MS);
	}

	function receive(data: unknown): void {
		heard();
		try {
			const content: unknown = JSON.parse(String(data));
			const announced = announcedBuild.safeParse(content);
			if (announced.success && isReloading(announced.data.buildId)) {
				close();
				return;
			}
			const message = liveMessage.parse(content);
			onMessage(message);
			if (message.type === "snapshot") onLink("open");
		} catch (error) {
			// Ignoring it would leave an old state: a new snapshot repairs all.
			console.error("Unreadable live message", error);
			fail();
		}
	}

	open();
	return {
		wake: () => {
			const now = Date.now();
			if (source && now - openedAt < WAKE_INTERVAL_MS) return;
			// What is displayed is old: say so until the snapshot arrives.
			if (heardAt > 0 && now - heardAt > SILENCE_MS) onLink("lost");
			open();
		},
		stop: close,
	};
}
