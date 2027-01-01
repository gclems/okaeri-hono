import { useSyncExternalStore } from "react";

// One timer for the whole page, and only while something shows the time.
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let now = new Date();

function subscribe(listener: () => void): () => void {
	if (listeners.size === 0) {
		timer = setInterval(() => {
			now = new Date();
			for (const tell of listeners) tell();
		}, 1_000);
	}
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
		if (listeners.size === 0) clearInterval(timer);
	};
}

/**
 * What the current time gives, such as a date or an hour. Rendered again only
 * when that changes, not each second.
 */
export function useNow<Value extends string | number>(
	read: (now: Date) => Value,
): Value {
	const current = () => {
		if (listeners.size === 0) now = new Date();
		return read(now);
	};
	// Twice, so that tests can also render without a browser.
	return useSyncExternalStore(subscribe, current, current);
}
