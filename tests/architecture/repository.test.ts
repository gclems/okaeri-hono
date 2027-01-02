import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");

function sourceFiles(): string[] {
	return ["server", "shared", "web"]
		.map((folder) => join(root, folder))
		.filter((folder) => existsSync(folder))
		.flatMap((folder) =>
			readdirSync(folder, { recursive: true, encoding: "utf8" }).map((file) =>
				join(folder, file),
			),
		)
		.filter((file) => /\.tsx?$/.test(file));
}

/** Home Assistant services that would open the door. */
const opensTheDoor = (code: string) =>
	/["'`](lock\.)?unlock["'`]|["'`]lock\.open["'`]/.test(code);

describe("repository rules", () => {
	it("F9: recognizes code that opens the door", () => {
		expect(opensTheDoor('call("lock", "unlock")')).toBe(true);
		expect(opensTheDoor('call("lock.open")')).toBe(true);
		expect(opensTheDoor('status === "unlocked"')).toBe(false);
	});

	it("F9: no source file opens the door", () => {
		const offenders = sourceFiles().filter((file) =>
			opensTheDoor(readFileSync(file, "utf8")),
		);
		expect(offenders).toEqual([]);
	});

	it("F11: tables are only described by the schema", () => {
		const offenders = sourceFiles().filter((file) =>
			/sqliteTable\(|create\s+(temp\w*\s+)?table/i.test(
				readFileSync(file, "utf8"),
			),
		);
		expect(offenders).toEqual([join(root, "server/db/schema.ts")]);
	});

	it("only the UniFi client accepts an unknown certificate", () => {
		const accepting = sourceFiles().filter((file) =>
			/rejectUnauthorized|checkServerIdentity/.test(readFileSync(file, "utf8")),
		);
		expect(accepting).toEqual([join(root, "server/unifi/unifi-request.ts")]);
	});

	it("F7: only one file knows how QR codes are made", () => {
		const users = sourceFiles().filter((file) =>
			/from "qr(\/|")/.test(readFileSync(file, "utf8")),
		);
		expect(users).toEqual([join(root, "server/unifi/qr-code.ts")]);
	});

	it("nothing stops checking certificates for the whole process", () => {
		const settings = [
			"package.json",
			"Dockerfile",
			".env.example",
			"vite.config.ts",
			".github/workflows/checks.yml",
		].map((file) => join(root, file));
		const offenders = [...sourceFiles(), ...settings].filter((file) =>
			/NODE_TLS_REJECT_UNAUTHORIZED|setGlobalDispatcher|globalAgent/.test(
				readFileSync(file, "utf8"),
			),
		);
		expect(offenders).toEqual([]);
	});

	it("F12: every dependency is pinned to an exact version", () => {
		const manifest = JSON.parse(
			readFileSync(join(root, "package.json"), "utf8"),
		) as Record<string, Record<string, string> | undefined>;
		const versions = Object.entries({
			...manifest.dependencies,
			...manifest.devDependencies,
		});
		expect(versions).not.toEqual([]);
		expect(
			versions.filter(
				([, version]) => !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version),
			),
		).toEqual([]);
	});
});
