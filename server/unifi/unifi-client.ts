import { z } from "zod";
import {
	createUnifiRequest,
	UnifiAnswerError,
	type UnifiOptions,
} from "./unifi-request.ts";
import type { WifiAccess } from "./wifi-payload.ts";

/** In bits per second. */
export type UplinkRate = { download: number; upload: number };

const list = z.object({ data: z.array(z.object({ id: z.string().min(1) })) });

/** Bounded: an endless average would make the screens refuse the whole home. */
const bitRate = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER).nullish();
const statistics = z.object({
	uplink: z.object({ rxRateBps: bitRate, txRateBps: bitRate }).nullish(),
});

const broadcast = z.object({
	name: z.string().min(1),
	hideName: z.boolean().nullish(),
	securityConfiguration: z
		.object({ type: z.string().nullish(), passphrase: z.string().nullish() })
		.nullish(),
});

/** How long a device other than the first one is used before checking again. */
const SUBSTITUTE_MS = 600_000;

/** Insisting with another device would not change these. */
const isRefusal = (status: number) => [401, 403, 429].includes(status);

/** This device has nothing to tell, which says nothing of the next one. */
const isAboutDevice = (error: unknown): error is UnifiAnswerError =>
	error instanceof UnifiAnswerError &&
	(error.status === null ||
		(error.status >= 400 && error.status < 500 && !isRefusal(error.status)));

/** An id that no longer exists. Some versions could call it invalid. */
const isUnknownId = (error: unknown): boolean =>
	error instanceof UnifiAnswerError &&
	(error.status === 404 || error.status === 400);

export type UnifiClient = ReturnType<typeof createUnifiClient>;

/** Reads the first site of a UniFi console, with one request at a time. */
export function createUnifiClient(options: UnifiOptions) {
	const ask = createUnifiRequest(options);
	let last: Promise<unknown> = Promise.resolve();

	let siteId: string | null = null;
	let broadcastId: string | null = null;
	let uplink: { id: string; until: number } | null = null;

	function get<Schema extends z.ZodType>(
		path: string,
		schema: Schema,
		signal: AbortSignal,
	): Promise<z.output<Schema>> {
		const answer = last.then(async () => {
			const result = schema.safeParse(parseJson(await ask(path, signal)));
			if (result.success) return result.data;
			throw new UnifiAnswerError(
				`UniFi sent an unexpected answer\n${z.prettifyError(result.error)}`,
			);
		});
		last = answer.catch(() => {});
		return answer;
	}

	async function findFirst(path: string, what: string, signal: AbortSignal) {
		const { data } = await get(path, list, signal);
		if (!data[0]) throw new UnifiAnswerError(`UniFi has no ${what}`);
		return data[0].id;
	}

	async function findSite(signal: AbortSignal): Promise<string> {
		siteId ??= await findFirst("/sites", "site", signal);
		return `/sites/${encodeURIComponent(siteId)}`;
	}

	/** Starts again from the lists when a remembered id is not known anymore. */
	async function withIds<Result>(read: () => Promise<Result>) {
		const wasRemembered = siteId !== null;
		try {
			return await read();
		} catch (error) {
			if (!isUnknownId(error)) throw error;
			siteId = broadcastId = uplink = null;
			if (!wasRemembered) throw error;
			return read();
		}
	}

	async function readUplink(
		site: string,
		deviceId: string,
		signal: AbortSignal,
	): Promise<UplinkRate | null> {
		const path = `${site}/devices/${encodeURIComponent(deviceId)}/statistics/latest`;
		const { rxRateBps, txRateBps } =
			(await get(path, statistics, signal)).uplink ?? {};
		// Both, or nothing: 0 would pass for a measure (C8).
		if (rxRateBps == null || txRateBps == null) return null;
		return { download: rxRateBps, upload: txRateBps };
	}

	/** The first device that gives a rate: normally, the first one of all. */
	async function findUplink(
		site: string,
		signal: AbortSignal,
	): Promise<UplinkRate> {
		const { data } = await get(`${site}/devices`, list, signal);
		let failure: UnifiAnswerError | null = null;
		for (const [index, { id }] of data.entries()) {
			try {
				const rate = await readUplink(site, id, signal);
				if (!rate) continue;
				// The router may only be restarting: another one does not replace it
				// for good.
				const until =
					index === 0 ? Infinity : performance.now() + SUBSTITUTE_MS;
				uplink = { id, until };
				return rate;
			} catch (error) {
				if (!isAboutDevice(error)) throw error;
				failure ??= error;
			}
		}
		throw failure ?? new UnifiAnswerError("No UniFi device gives its rate");
	}

	return {
		readRate: (signal: AbortSignal): Promise<UplinkRate> =>
			withIds(async () => {
				const site = await findSite(signal);
				if (uplink && performance.now() < uplink.until) {
					const rate = await readUplink(site, uplink.id, signal).catch(
						(error: unknown) => {
							if (isAboutDevice(error)) return null;
							throw error;
						},
					);
					if (rate) return rate;
				}
				uplink = null;
				return findUplink(site, signal);
			}),

		/**
		 * How to join the first Wi-Fi network. Sensitive: to be asked for only when
		 * somebody wants to see it, and neither kept nor logged.
		 */
		readWifiAccess: (signal: AbortSignal): Promise<WifiAccess> =>
			withIds(async () => {
				const site = await findSite(signal);
				const path = `${site}/wifi/broadcasts`;
				broadcastId ??= await findFirst(path, "Wi-Fi network", signal);
				const {
					name,
					hideName,
					securityConfiguration: security,
				} = await get(
					`${path}/${encodeURIComponent(broadcastId)}`,
					broadcast,
					signal,
				);
				// It may still hold a passphrase from before it was open.
				const isOpen = security?.type?.toUpperCase() === "OPEN";
				const passphrase = isOpen ? null : security?.passphrase || null;
				// A code that says "open" would not open a protected network.
				if (!passphrase && !isOpen) {
					throw new UnifiAnswerError("The Wi-Fi network has no passphrase");
				}
				return { name, passphrase, isHidden: hideName ?? false };
			}),
	};
}

/** An error of `JSON.parse` would quote the text, which can hold a passphrase. */
function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}
