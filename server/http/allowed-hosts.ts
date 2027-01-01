import { isIPv4, isIPv6 } from "node:net";
import type { MiddlewareHandler } from "hono";

/** Endings that the public DNS gives to nobody else than their owner. */
const PRIVATE_ENDINGS = [
	".ts.net",
	".local",
	".lan",
	".home.arpa",
	".internal",
];

/** Anyone can send a new name each time: the log must not follow. */
const MAX_LOGGED_HOSTS = 20;
const MAX_HOST_LENGTH = 260;

const ipv6 = /^\[([\da-f:.]+)\](?::\d{1,5})?$/i;
const name = /^([a-z\d_-]+(?:\.[a-z\d_-]+)*)\.?(?::\d{1,5})?$/i;
/** What browsers read as an IPv4 address, such as `127.1` or `0x7f000001`. */
const endsWithNumber = /(?:^|\.)(?:\d+|0x[\da-f]*)$/;

/**
 * Whether a page at this address can be trusted to be Okaeri. Another site can
 * make its own name point here, but that name still gives it away.
 */
export function isAllowedHost(
	host: string | undefined,
	allowedHosts: readonly string[],
): boolean {
	if (!host || host.length > MAX_HOST_LENGTH) return false;
	const address = ipv6.exec(host)?.[1];
	if (address) return isIPv6(address);

	const hostname = name.exec(host)?.[1]?.toLowerCase();
	if (!hostname) return false;
	if (endsWithNumber.test(hostname)) return isIPv4(hostname);
	return (
		// Only a local network gives names without a dot: `localhost`, a machine or
		// a container.
		!hostname.includes(".") ||
		PRIVATE_ENDINGS.some((ending) => hostname.endsWith(ending)) ||
		allowedHosts.includes(hostname)
	);
}

export type HostOptions = {
	/** In addition to private ones: exact names, in lower case. */
	allowed: readonly string[];
	/**
	 * Called once per refused host, or null when there was none. The last call
	 * says so: there are too many, and the next ones will not be told.
	 */
	onRefused: (host: string | null, isLast: boolean) => void;
};

/**
 * Refuses requests made to a name that is not ours (C1). `X-Forwarded-Host` is
 * ignored: a page can set it.
 */
export function checkHost({
	allowed,
	onRefused,
}: HostOptions): MiddlewareHandler {
	const refused = new Set<string | undefined>();
	return async (c, next) => {
		const host = c.req.header("host");
		if (isAllowedHost(host, allowed)) return next();
		const known = host?.slice(0, MAX_HOST_LENGTH).toLowerCase();
		if (!refused.has(known) && refused.size < MAX_LOGGED_HOSTS) {
			refused.add(known);
			onRefused(known ?? null, refused.size === MAX_LOGGED_HOSTS);
		}
		c.header("Cache-Control", "no-store");
		return c.text(
			"Adresse refusée. Le journal d’Okaeri dit comment l’autoriser.",
			421,
		);
	};
}
