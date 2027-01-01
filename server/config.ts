import { z } from "zod";

const environment = z.object({
	PORT: z.coerce.number().int().min(1).max(65535).default(3000),
	DATABASE_PATH: z.string().min(1).default("data/okaeri.sqlite"),
	OKAERI_VERSION: z.string().min(1).default("dev"),
});

export type Config = {
	port: number;
	databasePath: string;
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
	return {
		port: result.data.PORT,
		databasePath: result.data.DATABASE_PATH,
		version: result.data.OKAERI_VERSION,
	};
}
