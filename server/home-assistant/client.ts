import { setTimeout as sleep } from "node:timers/promises";
import type { Command } from "../home/commands.ts";
import type { HomeState } from "../home/home-state.ts";
import type { Log } from "../lib/log.ts";
import { waitBeforeRetry } from "../lib/retry.ts";
import { createCommandSender, type Link, type Outcome } from "./commands.ts";
import {
	answerWithin,
	type Connection,
	type Credentials,
	closeForGood,
	openConnection,
	RefusedTokenError,
} from "./connection.ts";
import { createForecastReader, type ForecastReader } from "./forecasts.ts";
import { synchronize } from "./synchronize.ts";
import { defaultTimings, type Timings } from "./timings.ts";

export type HomeAssistantOptions = Credentials & {
	home: HomeState;
	log: Log;
	timings?: Timings;
};

export type HomeAssistant = {
	/** Sends a command now, or not at all (F10). Never rejects. */
	send: (command: Command) => Promise<Outcome>;
	/** Only reads. Rejects at once when disconnected. */
	readForecasts: ForecastReader["read"];
	/** Closes the connection for good. */
	stop: () => Promise<void>;
};

/**
 * Keeps `home` in line with Home Assistant until stopped. Returns at once: an
 * unreachable Home Assistant is retried forever, in the background.
 */
export function startHomeAssistant(
	options: HomeAssistantOptions,
): HomeAssistant {
	const stopping = new AbortController();
	const { log, timings = defaultTimings } = options;
	const sender = createCommandSender({ log, timings });
	const forecasts = createForecastReader({ log, timings });
	const onOpen = (link: Link) => {
		sender.open(link);
		forecasts.open(link);
	};
	const running = keepConnected(options, onOpen, stopping.signal);
	return {
		send: sender.send,
		readForecasts: forecasts.read,
		stop: () => {
			stopping.abort(new Error("Okaeri is stopping"));
			return running;
		},
	};
}

async function keepConnected(
	options: HomeAssistantOptions,
	onOpen: (link: Link) => void,
	stopping: AbortSignal,
): Promise<void> {
	const { log, timings = defaultTimings } = options;
	let failures = 0;
	let lastFailure: Error | null = null;

	while (!stopping.aborted) {
		const startedAt = performance.now();
		const failure = await connectOnce(options, onOpen, timings, stopping);
		if (stopping.aborted) return;

		const wasStable = performance.now() - startedAt > timings.retryMaxMs;
		const isTokenRefused = failure instanceof RefusedTokenError;
		const wasTokenRefused = lastFailure instanceof RefusedTokenError;
		if (wasStable || isTokenRefused !== wasTokenRefused) failures = 0;
		failures += 1;
		// Said once, not at every attempt.
		if (wasStable || failure.message !== lastFailure?.message) {
			log.error("Home Assistant disconnected, retrying", failure.message);
		}
		lastFailure = failure;

		const wait = waitBeforeRetry(
			failures,
			timings.retryMinMs,
			isTokenRefused ? timings.refusedTokenRetryMaxMs : timings.retryMaxMs,
		);
		await sleep(wait, undefined, { signal: stopping }).catch(() => {});
	}
}

/** Lives as long as one connection, and returns why it ended. */
async function connectOnce(
	options: HomeAssistantOptions,
	onOpen: (link: Link) => void,
	timings: Timings,
	stopping: AbortSignal,
): Promise<Error> {
	const { home, log } = options;
	const ended = new AbortController();
	const signal = AbortSignal.any([stopping, ended.signal]);
	let connection: Connection | undefined;
	try {
		connection = await openConnection(
			options,
			timings.connectTimeoutMs,
			stopping,
		);
		const opened = connection;
		connection.addEventListener("disconnected", (lost) => {
			// Before the library schedules its own reconnection.
			lost.close();
			ended.abort(new Error("Home Assistant connection lost"));
		});
		await synchronize({
			connection,
			home,
			log,
			timings,
			signal,
			// Not before: screens would take the previous state for the current one.
			onLoaded: () => {
				onOpen({
					connection: opened,
					signal,
					giveUp: (reason) => ended.abort(reason),
				});
				home.setConnected(true);
			},
		});
		return await pingUntilSilent(connection, timings, signal);
	} catch (error) {
		const reason = signal.aborted ? signal.reason : error;
		return reason instanceof Error ? reason : new Error(String(reason));
	} finally {
		ended.abort();
		home.setConnected(false);
		if (connection) closeForGood(connection);
	}
}

/** A connection cut without notice still looks open, and only a ping tells. */
async function pingUntilSilent(
	connection: Connection,
	timings: Timings,
	signal: AbortSignal,
): Promise<never> {
	while (true) {
		await sleep(timings.pingIntervalMs, undefined, { signal });
		await answerWithin(connection.ping(), timings.pingTimeoutMs, signal);
	}
}
