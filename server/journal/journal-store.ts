import { and, desc, eq, gte, lt, lte, min, sql } from "drizzle-orm";
import type { Queries } from "../db/database.ts";
import { journalEvents } from "../db/schema.ts";

export type JournalEvent = typeof journalEvents.$inferSelect;

export type JournalStore = {
	/** All the writes made inside, or none. */
	transaction: <Result>(run: () => Result) => Result;
	latest: (entityId: string) => JournalEvent | null;
	/** Returns the id of the event. */
	add: (event: Omit<JournalEvent, "id">) => number;
	remove: (id: number) => void;
	/** From the latest, or from the one that precedes an id. */
	read: (page: { before?: number; limit: number }) => JournalEvent[];
	/** Forgets what was recorded before the first event of this period. */
	purge: (period: { from: Date; to: Date }) => void;
};

/** Every function can throw. */
export function createJournalStore(queries: Queries): JournalStore {
	// Prepared once: the first load asks it for every entity.
	const latest = queries
		.select()
		.from(journalEvents)
		.where(eq(journalEvents.entityId, sql.placeholder("entityId")))
		.orderBy(desc(journalEvents.id))
		.limit(1)
		.prepare();

	return {
		transaction: (run) => queries.transaction(run),
		latest: (entityId) => latest.get({ entityId }) ?? null,
		add: (event) =>
			Number(queries.insert(journalEvents).values(event).run().lastInsertRowid),
		remove: (id) => {
			queries.delete(journalEvents).where(eq(journalEvents.id, id)).run();
		},
		read: ({ before, limit }) =>
			queries
				.select()
				.from(journalEvents)
				.where(before === undefined ? undefined : lt(journalEvents.id, before))
				.orderBy(desc(journalEvents.id))
				.limit(limit)
				.all(),
		// By order of recording, and not by date: while the clock is wrong, events
		// get a wrong date. Without any event in the period, nothing is deleted: the
		// clock may be far ahead.
		purge: ({ from, to }) => {
			const firstKept = queries
				.select({ id: min(journalEvents.id) })
				.from(journalEvents)
				.where(
					and(
						gte(journalEvents.at, from.toISOString()),
						lte(journalEvents.at, to.toISOString()),
					),
				);
			queries
				.delete(journalEvents)
				.where(lt(journalEvents.id, firstKept))
				.run();
		},
	};
}
