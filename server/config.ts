import { z } from "zod";

// Messages never repeat a value: one could be the token.
const host = /^(\[[\da-f:.]+\]|[\w.-]+)(:\d{1,5})?$/i;

/** A name only, which is compared as a whole: `*.example.org` would not work. */
const hostname = /^[a-z\d_-]+(\.[a-z\d_-]+)*$/;

const allowedHosts = z
	.string()
	.default("")
	.transform((list) =>
		list
			.split(",")
			.map((item) => item.trim().toLowerCase().replace(/\.$/, ""))
			.filter((item) => item !== ""),
	)
	.refine(
		(names) => names.every((item) => hostname.test(item)),
		"Expected names separated by commas, without http://, port or *",
	);

/** Docker Compose gives an empty text for a variable that is not set. */
const optional = <Schema extends z.ZodType>(schema: Schema) =>
	z.preprocess(
		(value) =>
			typeof value === "string" && value.trim() === "" ? undefined : value,
		schema,
	);

const environment = z.object({
	HOME_ASSISTANT_URL: z
		.string()
		.trim()
		.regex(host, "Expected a host and an optional port, without ws:// or path"),
	HOME_ASSISTANT_SCHEME: z.enum(["ws", "wss"]).default("wss"),
	HOME_ASSISTANT_TOKEN: z.string().trim().min(1, "Expected a token"),
	PORT: z.coerce.number().int().min(1).max(65535).default(3000),
	DATABASE_PATH: z.string().min(1).default("data/okaeri.sqlite"),
	OKAERI_ALLOWED_HOSTS: allowedHosts,
	OKAERI_VERSION: z.string().min(1).default("dev"),
	// Same names and same defaults as the Laravel version, which shares them.
	LATITUDE: optional(z.coerce.number().min(-90).max(90).default(48.8566)),
	LONGITUDE: optional(z.coerce.number().min(-180).max(180).default(2.3522)),
	MET_NO_USER_AGENT: optional(
		z
			.string()
			.trim()
			.regex(/^[ -~]+$/, "Expected letters without accents")
			.optional(),
	),
	// Only for tests, which must never reach the real one.
	MET_NO_URL: optional(
		z.url().default("https://api.met.no/weatherapi/sunrise/3.0/sun"),
	),
});

// Both as in the Laravel version, which shares them. Plain http is accepted too.
const unifiUrl = z
	.string()
	.refine((text) => {
		const url = URL.parse(text);
		return (
			/^https?:\/\//i.test(text) &&
			url !== null &&
			!url.username &&
			!url.password &&
			!/[?#\s]/.test(text)
		);
	})
	// Paths follow.
	.transform((text) => text.replace(/\/+$/, ""));

/** What a header can hold. */
const unifiKey = z.string().regex(/^[!-~]+$/);

export type Config = {
	homeAssistant: {
		/** Address of the WebSocket API. */
		url: string;
		token: string;
	};
	port: number;
	databasePath: string;
	/** Names that screens may use, besides those of a private network. */
	allowedHosts: string[];
	version: string;
	metNorway: {
		url: string;
		userAgent: string;
		/** Sensitive: never logged. */
		place: { latitude: number; longitude: number };
	};
	/** Null when it cannot be used. Both are sensitive: never logged. */
	unifi: { url: string; apiKey: string } | null;
	/** Why UniFi is left out although something is set. Holds no value. */
	unifiProblem: string | null;
};

/** Never fails: without UniFi, the rest of the home still works. */
function readUnifi(
	variables: Record<string, string | undefined>,
): Pick<Config, "unifi" | "unifiProblem"> {
	const without = (unifiProblem: string | null) => ({
		unifi: null,
		unifiProblem,
	});
	const address = variables.UNIFY_URL?.trim();
	const key = variables.UNIFY_API_KEY?.trim();
	if (!address && !key) return without(null);
	if (!address) return without("UNIFY_API_KEY is set without UNIFY_URL");
	if (!key) return without("UNIFY_URL is set without UNIFY_API_KEY");
	const { data: url } = unifiUrl.safeParse(address);
	if (!url) {
		return without(
			"UNIFY_URL: expected http:// or https://, a host and an optional port",
		);
	}
	const { data: apiKey } = unifiKey.safeParse(key);
	if (!apiKey) {
		return without("UNIFY_API_KEY: expected no accents nor spaces");
	}
	return { unifi: { url, apiKey }, unifiProblem: null };
}

/** Reads the configuration, or fails with every invalid variable listed. */
export function readConfig(
	variables: Record<string, string | undefined>,
): Config {
	const result = environment.safeParse(variables);
	if (!result.success) {
		throw new Error(`Invalid configuration\n${z.prettifyError(result.error)}`);
	}
	const { HOME_ASSISTANT_SCHEME: scheme, HOME_ASSISTANT_URL: address } =
		result.data;
	return {
		homeAssistant: {
			url: `${scheme}://${address}/api/websocket`,
			token: result.data.HOME_ASSISTANT_TOKEN,
		},
		port: result.data.PORT,
		databasePath: result.data.DATABASE_PATH,
		allowedHosts: result.data.OKAERI_ALLOWED_HOSTS,
		version: result.data.OKAERI_VERSION,
		metNorway: {
			url: result.data.MET_NO_URL,
			userAgent:
				result.data.MET_NO_USER_AGENT ?? `Okaeri/${result.data.OKAERI_VERSION}`,
			place: {
				latitude: result.data.LATITUDE,
				longitude: result.data.LONGITUDE,
			},
		},
		...readUnifi(variables),
	};
}
