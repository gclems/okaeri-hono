import type { Context } from "hono";
import { api, type CommandError, type JournalPage } from "#shared/api.ts";
import type { HomeState } from "../home/home-state.ts";
import type { Journal } from "../journal/journal.ts";

export type JournalOptions = {
	home: Pick<HomeState, "locate">;
	journal: Pick<Journal, "read">;
};

/** Gives the journal by pages, with the names that the home has now. */
export function createJournalHandler({ home, journal }: JournalOptions) {
	return (c: Context): Response => {
		c.header("Cache-Control", "no-store");
		const query = api.journal.query.safeParse(c.req.query());
		if (!query.success) return c.json<CommandError>({ error: "invalid" }, 422);
		const { before, limit } = query.data;
		// One more, to know whether another page follows.
		const found = journal.read({ before, limit: limit + 1 });
		const events = found.slice(0, limit);
		return c.json<JournalPage>({
			events: events.map((event) => ({
				...event,
				...home.locate(event.entityId),
			})),
			next: found.length > limit ? (events.at(-1)?.id ?? null) : null,
		});
	};
}
