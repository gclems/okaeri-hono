import { readConfig } from "./config.ts";
import { openDatabase } from "./db/database.ts";
import { createApp } from "./http/app.ts";
import { startServer } from "./http/server.ts";
import { log } from "./lib/log.ts";

const config = readConfig(process.env);
const database = openDatabase(config.databasePath);
const app = createApp({
	version: config.version,
	webRoot: "dist",
	checkDatabase: database.check,
	onError: log.error,
});
const server = await startServer(app, config.port);
log.info("Okaeri started", { port: server.port, version: config.version });

let isStopping = false;

async function stop(signal: string): Promise<void> {
	if (isStopping) return;
	isStopping = true;
	log.info("Okaeri stopping", { signal });
	await server.stop();
	database.close();
	log.info("Okaeri stopped");
}

process.on("SIGTERM", stop);
process.on("SIGINT", stop);
