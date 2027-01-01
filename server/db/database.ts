import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Sqlite from "better-sqlite3";

export type Database = {
	/** Throws when the database can no longer be read. */
	check: () => void;
	close: () => void;
};

export function openDatabase(path: string): Database {
	mkdirSync(dirname(path), { recursive: true });
	const sqlite = new Sqlite(path);
	sqlite.pragma("journal_mode = WAL");
	return {
		check: () => {
			sqlite.prepare("select count(*) from sqlite_schema").get();
		},
		close: () => {
			sqlite.close();
		},
	};
}
