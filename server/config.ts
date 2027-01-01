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
});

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
};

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
	};
}
