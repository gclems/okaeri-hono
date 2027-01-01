/** One action at a time, done once the delay has passed without a newer one. */
export function createDelayedAction(delayMs: number) {
	let waiting: {
		action: () => void;
		timer: ReturnType<typeof setTimeout>;
	} | null = null;

	function cancel(): void {
		clearTimeout(waiting?.timer);
		waiting = null;
	}

	/** Does it now, if it is still waiting. */
	function flush(): void {
		const action = waiting?.action;
		cancel();
		action?.();
	}

	return {
		schedule(action: () => void): void {
			cancel();
			waiting = { action, timer: setTimeout(flush, delayMs) };
		},
		cancel,
		flush,
	};
}
