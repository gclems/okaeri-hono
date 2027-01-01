import { defineConfig } from "drizzle-kit";

/** For `npm run db:generate`, which writes a migration after a schema change. */
export default defineConfig({
	dialect: "sqlite",
	schema: "./server/db/schema.ts",
	out: "./server/db/migrations",
});
