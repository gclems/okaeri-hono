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

/**
 * Of the UniFi console. Always https: its key must not cross the network in
 * clear. The final slash goes, since paths follow.
 */
const consoleUrl = z
	.string()
	.trim()
	.refine((text) => {
		const url = URL.parse(text);
		return (
			url?.protocol === "https:" &&
			!url.username &&
			!url.password &&
			!/[?#\s]/.test(text)
		);
	}, "Expected https://, a host and an optional port")
	.transform((text) => text.replace(/\/+$/, ""))
	.optional();

const knownVariables = z.object({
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
	// Same names as the Laravel version, for the same reason.
	UNIFY_URL: optional(consoleUrl),
	UNIFY_API_KEY: optional(
		z
			.string()
			.trim()
			.regex(/^[!-~]+$/, "Expected letters without accents nor spaces")
			.optional(),
	),
});

const environment = knownVariables.superRefine(
	({ UNIFY_URL, UNIFY_API_KEY }, context) => {
		if (!UNIFY_URL === !UNIFY_API_KEY) return;
		const [missing, given] = UNIFY_URL
			? ["UNIFY_API_KEY", "UNIFY_URL"]
			: ["UNIFY_URL", "UNIFY_API_KEY"];
		context.addIssue({
			code: "custom",
			path: [missing],
			message: `Expected with ${given}, or neither of them`,
		});
	},
);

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
	/** Null when it is not used. Both are sensitive: never logged. */
	unifi: { url: string; apiKey: string } | null;
};

/** Reads the configuration, or fails with every invalid variable listed. */
export function readConfig(
	variables: Record<string, string | undefined>,
): Config {
	const result = environment.safeParse(variables);
	if (!result.success) {
		throw new Error(`Invalid configuration\n${z.prettifyError(result.error)}`);
	}
	const {
		HOME_ASSISTANT_SCHEME: scheme,
		HOME_ASSISTANT_URL: address,
		UNIFY_URL: unifiUrl,
		UNIFY_API_KEY: unifiKey,
	} = result.data;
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
		unifi: unifiUrl && unifiKey ? { url: unifiUrl, apiKey: unifiKey } : null,
	};
}
