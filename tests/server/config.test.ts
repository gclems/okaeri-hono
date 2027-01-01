import { expect, it } from "vitest";
import { readConfig } from "../../server/config.ts";

it("uses defaults for local development", () => {
	expect(readConfig({})).toEqual({
		port: 3000,
		databasePath: "data/okaeri.sqlite",
		version: "dev",
	});
});

it("names every invalid variable at once", () => {
	const read = () => readConfig({ PORT: "door", DATABASE_PATH: "" });
	expect(read).toThrow(/PORT/);
	expect(read).toThrow(/DATABASE_PATH/);
});
