export type JournalView<Event> = {
	/** Null until the first answer. Kept when a later one fails. */
	events: Event[] | null;
	hasFailed: boolean;
};

export type JournalFollower = {
	/** To be called each time the journal may have changed. */
	refresh: () => void;
	stop: () => void;
};

const MIN_INTERVAL_MS = 1_000;
const RETRY_MS = 30_000;

/**
 * Reads the journal when asked. Close requests share one read, and reads never
 * overlap: one asked for during another follows it, so the last one always wins.
 */
export function followJournal<Event>(
	read: () => Promise<Event[]>,
	onView: (view: JournalView<Event>) => void,
): JournalFollower {
	let events: Event[] | null = null;
	let isReading = false;
	let isRequested = false;
	let isStopped = false;
	let startedAt = Number.NEGATIVE_INFINITY;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function refresh(): void {
		isRequested = true;
		if (isStopped || isReading) return;
		clearTimeout(timer);
		const wait = startedAt + MIN_INTERVAL_MS - performance.now();
		if (wait > 0) timer = setTimeout(run, wait);
		else void run();
	}

	async function run(): Promise<void> {
		isReading = true;
		isRequested = false;
		startedAt = performance.now();
		let hasFailed = false;
		try {
			const answer = await read();
			if (!isStopped) events = answer;
		} catch {
			hasFailed = true;
		}
		isReading = false;
		if (isStopped) return;
		onView({ events, hasFailed });
		if (isRequested) refresh();
		else if (hasFailed) timer = setTimeout(refresh, RETRY_MS);
	}

	return {
		refresh,
		stop: () => {
			isStopped = true;
			clearTimeout(timer);
		},
	};
}
