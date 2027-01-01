import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Sqlite from "better-sqlite3";
import { getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openDatabase } from "../../../server/db/database.ts";
import * as schema from "../../../server/db/schema.ts";

/** The three tables of F11, and the one where Drizzle notes what it has done. */
const TABLES = [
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
	expect(Object.keys(readTables(path)).toSorted()).toEqual(TABLES.toSorted());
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

it("adds the journal to the version already deployed, and keeps its data", () => {
	const migrations = join(import.meta.dirname, "../../../server/db/migrations");
	const deployed = join(folder, "migrations");
	mkdirSync(join(deployed, "meta"), { recursive: true });
	cpSync(
		join(migrations, "0000_weather_and_sun.sql"),
		join(deployed, "0000_weather_and_sun.sql"),
	);
	const notes = JSON.parse(
		readFileSync(join(migrations, "meta/_journal.json"), "utf8"),
	);
	writeFileSync(
		join(deployed, "meta/_journal.json"),
		JSON.stringify({ ...notes, entries: notes.entries.slice(0, 1) }),
	);
	path = join(folder, "okaeri.sqlite");
	const old = new Sqlite(path);
	migrate(drizzle({ client: old }), { migrationsFolder: deployed });
	old.exec(
		"insert into hourly_forecasts (device_id, at) values ('d', '2027-01-15T13:00:00.000Z');" +
			"insert into sun_phases (date, latitude, longitude) values ('2027-01-15', 45, 3)",
	);
	old.close();
	expect(Object.keys(readTables(path))).not.toContain("journal_events");

	const database = openDatabase(path);
	const { hourlyForecasts, sunPhases, journalEvents } = schema;
	expect(database.queries.select().from(hourlyForecasts).all()).toMatchObject([
		{ deviceId: "d", at: "2027-01-15T13:00:00.000Z" },
	]);
	expect(database.queries.select().from(sunPhases).all()).toMatchObject([
		{ date: "2027-01-15", latitude: 45, longitude: 3 },
	]);
	expect(database.queries.select().from(journalEvents).all()).toEqual([]);
	database.close();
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
