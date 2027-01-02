import { setTimeout as sleep } from "node:timers/promises";
import type { WifiQrCodeError } from "#shared/api.ts";
import type { Log } from "../lib/log.ts";
import { drawQrCode } from "./qr-code.ts";
import { UnifiAnswerError, UnifiUnreachableError } from "./unifi-request.ts";
import { type WifiAccess, wifiPayload } from "./wifi-payload.ts";

export const defaultTimings = {
	/** Between the beginnings of two reads, for a page that would insist. */
	spacingMs: 2_000,
	/** For one read, which takes several requests. */
	timeoutMs: 10_000,
};

export type WifiQrCodeOptions = {
	/** Null when UniFi is not configured. */
	readAccess: ((signal: AbortSignal) => Promise<WifiAccess>) | null;
	stopping: AbortSignal;
	log: Log;
	timings?: typeof defaultTimings;
};

export type WifiQrCode = {
	/** Never rejects. */
	read: () => Promise<{ svg: string } | WifiQrCodeError>;
};

/**
 * Draws the access to the Wi-Fi each time it is asked for, and keeps nothing:
 * calls that come during a read, or too soon after one, wait for the same answer.
 */
export function createWifiQrCode({
	readAccess,
	stopping,
	log,
	timings = defaultTimings,
}: WifiQrCodeOptions): WifiQrCode {
	let reading: ReturnType<WifiQrCode["read"]> | null = null;
	let nextStart = 0;

	async function start(
		access: NonNullable<typeof readAccess>,
	): ReturnType<WifiQrCode["read"]> {
		const wait = nextStart - performance.now();
		if (wait > 0) {
			await sleep(wait, undefined, { signal: stopping }).catch(() => {});
		}
		nextStart = performance.now() + timings.spacingMs;
		const timeout = AbortSignal.timeout(timings.timeoutMs);
		try {
			const signal = AbortSignal.any([stopping, timeout]);
			return { svg: drawQrCode(wifiPayload(await access(signal))) };
		} catch (error) {
			if (stopping.aborted) return { error: "unavailable" };
			const isUnreachable = error instanceof UnifiUnreachableError;
			// Any other error could quote what was being drawn.
			const isSafe = isUnreachable || error instanceof UnifiAnswerError;
			const isLate = timeout.aborted || (isUnreachable && error.isTimeout);
			log.error(
				"Wi-Fi access not read",
				isLate
					? "UniFi did not answer in time"
					: isSafe
						? error.message
						: "Unexpected error",
			);
			return { error: isLate ? "timeout" : "refused" };
		}
	}

	return {
		read: async () => {
			if (!readAccess || stopping.aborted) return { error: "unavailable" };
			reading ??= start(readAccess).finally(() => {
				reading = null;
			});
			return reading;
		},
	};
}
