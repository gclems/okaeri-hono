import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import Sqlite from "better-sqlite3";
import {
	type BetterSQLite3Database,
	drizzle,
} from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

export type Queries = BetterSQLite3Database;

export type Database = {
	queries: Queries;
	/** Throws when the database can no longer be read. */
	check: () => void;
	close: () => void;
};

const migrationsFolder = join(import.meta.dirname, "migrations");

/** Opens the database with its tables up to date, or fails. */
export function openDatabase(path: string): Database {
	mkdirSync(dirname(path), { recursive: true });
	const sqlite = new Sqlite(path);
	const queries = drizzle({ client: sqlite });
	try {
		sqlite.pragma("journal_mode = WAL");
		// All of them or none: they run in one transaction.
		migrate(queries, { migrationsFolder });
		// Every write waits in the only process, and so do screens and commands (C7).
		// When another program blocks one, the journal tries again later.
		sqlite.pragma("busy_timeout = 200");
	} catch (error) {
		sqlite.close();
		throw new Error("The database could not be migrated", { cause: error });
	}
	return {
		queries,
		check: () => {
			sqlite.prepare("select count(*) from sqlite_schema").get();
		},
		close: () => {
			sqlite.close();
		},
	};
}
