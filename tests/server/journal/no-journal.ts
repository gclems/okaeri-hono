import type { Journal } from "../../../server/journal/journal.ts";

/** For tests that have nothing to say about the journal. */
export const noJournal: Pick<Journal, "read" | "subscribe"> = {
	read: () => [],
	subscribe: () => () => {},
};
