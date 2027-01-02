import { readConfig } from "./config.ts";
import { openDatabase } from "./db/database.ts";
import { createHomeState } from "./home/home-state.ts";
import { startHomeAssistant } from "./home-assistant/client.ts";
import { createApp } from "./http/app.ts";
import { startServer } from "./http/server.ts";
import { startJournal } from "./journal/journal.ts";
import { createJournalStore } from "./journal/journal-store.ts";
import { log } from "./lib/log.ts";
import { createMetNorway, roundPlace } from "./sun/met-norway.ts";
import { startSun } from "./sun/sun.ts";
import { createSunStore } from "./sun/sun-store.ts";
import { startNetwork } from "./unifi/network.ts";
import { createUnifiClient } from "./unifi/unifi-client.ts";
import { createWifiQrCode } from "./unifi/wifi-qr-code.ts";
import { createForecastStore } from "./weather/forecast-store.ts";
import { startWeather } from "./weather/weather.ts";

const config = readConfig(process.env);
const database = openDatabase(config.databasePath);
const home = createHomeState({
	onDeviceError: (deviceId, error) =>
		log.error("Device left out", error, { deviceId }),
	onJournalError: (deviceId, error) =>
		log.error("Device not followed by the journal", error, { deviceId }),
});
// Before the server, so that the first screen gets what the database remembers.
const stopWeather = startWeather({
	home,
	// Only called once connected, when the client below exists.
	readForecasts: (entityId, kind) =>
		homeAssistant.readForecasts(entityId, kind),
	store: createForecastStore(database.queries),
	log,
});
const sun = startSun({
	readPhase: createMetNorway(config.metNorway),
	store: createSunStore(database.queries, roundPlace(config.metNorway.place)),
	log,
});
if (config.unifiProblem) log.error("UniFi not used", config.unifiProblem);
const unifi = config.unifi && createUnifiClient(config.unifi);
const network = startNetwork({ readRate: unifi?.readRate ?? null, log });
const journal = startJournal({
	home,
	store: createJournalStore(database.queries),
	log,
});
const stopping = new AbortController();
const app = createApp({
	version: config.version,
	webRoot: "dist",
	checkDatabase: database.check,
	homeAssistantHealth: () => ({
		connected: home.isConnected(),
		...home.counts(),
	}),
	commands: {
		home,
		// Started after the server (F13). Until then, the home is not connected,
		// and nothing is sent.
		send: (command) => homeAssistant.send(command),
	},
	journal: { home, journal },
	wifiQrCode: createWifiQrCode({
		readAccess: unifi?.readWifiAccess ?? null,
		stopping: stopping.signal,
		log,
	}),
	hosts: {
		allowed: config.allowedHosts,
		onRefused: (host, isLast) => {
			log.error(
				"Host refused",
				"If this address is yours, add its name to OKAERI_ALLOWED_HOSTS",
				{ host },
			);
			if (isLast) {
				log.info("Too many refused hosts: no other will be logged");
			}
		},
	},
	live: { home, sun, network, journal, stopping: stopping.signal },
	onError: log.error,
});
const server = await startServer(app, config.port);
log.info("Okaeri started", { port: server.port, version: config.version });
const homeAssistant = startHomeAssistant({
	...config.homeAssistant,
	home,
	log,
});

let isStopping = false;

async function stop(signal: string): Promise<void> {
	if (isStopping) return;
	isStopping = true;
	log.info("Okaeri stopping", { signal });
	stopping.abort();
	stopWeather();
	sun.stop();
	network.stop();
	await Promise.all([server.stop(), homeAssistant.stop()]);
	// Last, so that it saves what was still received.
	journal.stop();
	database.close();
	log.info("Okaeri stopped");
	// A socket whose other end vanished never finishes closing.
	process.exit();
}

process.on("SIGTERM", stop);
process.on("SIGINT", stop);
