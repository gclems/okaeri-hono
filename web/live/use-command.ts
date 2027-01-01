import { useEffect, useRef, useState } from "react";
import type { CommandError } from "#shared/api.ts";

/** The new state usually follows the answer, or comes before it. */
const STATE_DELAY_MS = 2_000;

type Options = {
	/** What the stream says of the target. Any change ends the wait. */
	current: string;
	onFailure: (failure: CommandError) => void;
};

/**
 * Follows one command at a time. It only tells that something is pending: what is
 * displayed changes through the stream alone.
 */
export function useCommand({ current, onFailure }: Options) {
	const [pending, setPending] = useState<{ since: string } | null>(null);
	if (pending && pending.since !== current) setPending(null);

	const latest = useRef(pending);
	useEffect(() => {
		latest.current = pending;
	}, [pending]);

	async function send(
		command: () => Promise<CommandError | null>,
	): Promise<void> {
		const sent = { since: current };
		setPending(sent);
		const failure = await command();
		// Otherwise the stream has settled it, or a newer command replaced it.
		if (latest.current !== sent) return;
		const clear = () => setPending((now) => (now === sent ? null : now));
		if (failure) {
			clear();
			onFailure(failure);
		} else setTimeout(clear, STATE_DELAY_MS);
	}

	return { isPending: pending !== null, send };
}
