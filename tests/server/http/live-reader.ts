import { type LiveMessage, liveMessage } from "#shared/live-messages.ts";

/** Reads a live stream as a screen does, and rejects an unexpected message. */
export class LiveReader {
	messages: LiveMessage[] = [];
	heartbeats = 0;
	hasEnded = false;
	response: Response;
	#aborter: AbortController;

	static async open(url: string): Promise<LiveReader> {
		const aborter = new AbortController();
		const response = await fetch(url, { signal: aborter.signal });
		return new LiveReader(response, aborter);
	}

	constructor(response: Response, aborter = new AbortController()) {
		this.response = response;
		this.#aborter = aborter;
		void this.#read().finally(() => {
			this.hasEnded = true;
		});
	}

	close(): void {
		this.#aborter.abort();
	}

	async #read(): Promise<void> {
		const decoder = new TextDecoder();
		let text = "";
		try {
			for await (const chunk of this.response.body ?? []) {
				text += decoder.decode(chunk, { stream: true });
				const events = text.split("\n\n");
				text = events.pop() ?? "";
				for (const event of events) this.#receive(event);
			}
		} catch {
			// Cut by either side.
		}
	}

	#receive(event: string): void {
		if (event.startsWith("event: heartbeat\n")) this.heartbeats += 1;
		else this.messages.push(liveMessage.parse(JSON.parse(event.slice(6))));
	}
}
