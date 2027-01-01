import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Sqlite from "better-sqlite3";
import { getTableColumns } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openDatabase } from "../../../server/db/database.ts";
import * as schema from "../../../server/db/schema.ts";

/** The three tables of F11, and the one where Drizzle notes what it has done. */
const ALLOWED = [
	"journal_events",
	"hourly_forecasts",
	"sun_phases",
	"__drizzle_migrations",
];

let folder: string;
let path: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "okaeri-database-"));
	path = join(folder, "data/okaeri.sqlite");
});

afterEach(() => rmSync(folder, { recursive: true }));

/** Columns of each table of the file. */
function readTables(file: string): Record<string, string[]> {
	const sqlite = new Sqlite(file, { readonly: true });
	try {
		const tables = sqlite
			.prepare("select name from sqlite_schema where type = 'table'")
			.pluck()
			.all() as string[];
		return Object.fromEntries(
			tables.map((table) => [
				table,
				sqlite
					.prepare("select name from pragma_table_info(?)")
					.pluck()
					.all(table) as string[],
			]),
		);
	} finally {
		sqlite.close();
	}
}

it("F11: holds the tables of the register, and no other", () => {
	openDatabase(path).close();
	const tables = Object.keys(readTables(path));
	expect(tables).toContain("hourly_forecasts");
	expect(tables).toContain("sun_phases");
	expect(tables.filter((name) => !ALLOWED.includes(name))).toEqual([]);
});

it("F11: migrations match the schema", () => {
	openDatabase(path).close();
	const tables = readTables(path);
	for (const table of Object.values(schema)) {
		expect(tables[getTableConfig(table).name]).toEqual(
			Object.values(getTableColumns(table)).map(({ name }) => name),
		);
	}
});

it("migrates a file that exists without any table, then leaves it as it is", () => {
	path = join(folder, "okaeri.sqlite");
	// As the previous versions left it: one of 0 bytes, or only a header.
	writeFileSync(path, "");
	const old = new Sqlite(path);
	old.pragma("journal_mode = WAL");
	old.close();
	expect(readTables(path)).toEqual({});

	const first = openDatabase(path);
	first.check();
	first.queries
		.insert(schema.hourlyForecasts)
		.values({ deviceId: "d", at: "2027-01-15T13:00:00.000Z" })
		.run();
	first.close();
	const tables = readTables(path);

	const second = openDatabase(path);
	expect(second.queries.select().from(schema.hourlyForecasts).all()).toEqual([
		{
			deviceId: "d",
			at: "2027-01-15T13:00:00.000Z",
			condition: null,
			temperature: null,
			temperatureUnit: null,
			humidity: null,
		},
	]);
	second.close();
	expect(readTables(path)).toEqual(tables);
});

it("refuses to start with a database it cannot migrate", () => {
	path = join(folder, "okaeri.sqlite");
	const other = new Sqlite(path);
	other.exec("create table sun_phases (something text)");
	other.close();
	expect(() => openDatabase(path)).toThrow("could not be migrated");
	// Nothing is left halfway.
	expect(Object.keys(readTables(path))).not.toContain("hourly_forecasts");

	writeFileSync(path, "This is not a database, and long enough to tell.");
	expect(() => openDatabase(path)).toThrow("could not be migrated");
});
