import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");
let folder: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "okaeri-process-"));
});

afterEach(() => rmSync(folder, { recursive: true }));

async function freePort(): Promise<number> {
	const server = createServer().listen(0);
	await once(server, "listening");
	const address = server.address();
	server.close();
	if (!address || typeof address === "string") throw new Error("No port");
	return address.port;
}

function start(environment: Record<string, string>) {
	const child = spawn(process.execPath, ["server/main.ts"], {
		cwd: root,
		env: {
			...process.env,
			DATABASE_PATH: join(folder, "data/okaeri.sqlite"),
			...environment,
		},
	});
	const output = { text: "" };
	child.stdout.on("data", (chunk) => {
		output.text += chunk;
	});
	child.stderr.on("data", (chunk) => {
		output.text += chunk;
	});
	return { child, output, exit: once(child, "exit") };
}

it("starts, creates its database, and stops cleanly on SIGTERM", async () => {
	const port = await freePort();
	const { child, output, exit } = start({ PORT: String(port) });
	try {
		await expect
			.poll(() => output.text, { timeout: 5_000 })
			.toContain("Okaeri started");
		const response = await fetch(`http://localhost:${port}/healthz`);
		expect(response.status).toBe(200);
		expect(existsSync(join(folder, "data/okaeri.sqlite"))).toBe(true);
	} finally {
		child.kill("SIGTERM");
	}
	expect(await exit).toEqual([0, null]);
	expect(output.text).toContain("Okaeri stopped");
}, 10_000);

it("refuses to start with an invalid configuration", async () => {
	const { output, exit } = start({ PORT: "door" });
	expect((await exit)[0]).toBe(1);
	expect(output.text).toContain("PORT");
}, 10_000);
