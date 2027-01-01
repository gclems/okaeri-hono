type Level = "info" | "error";

function write(level: Level, message: string, details: object): void {
	const line = JSON.stringify({
		time: new Date().toISOString(),
		level,
		message,
		...details,
	});
	(level === "error" ? process.stderr : process.stdout).write(`${line}\n`);
}

/** One JSON object per line, readable through `docker logs`. */
export const log = {
	info: (message: string, details: object = {}) =>
		write("info", message, details),
	error: (message: string, error: unknown, details: object = {}) =>
		write("error", message, {
			...details,
			error: error instanceof Error ? error.stack : String(error),
		}),
};

export type Log = typeof log;
