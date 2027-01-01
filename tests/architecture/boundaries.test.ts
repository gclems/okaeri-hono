import { spawnSync } from "node:child_process";
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");

type Case = { file: string; code: string };
type Diagnostic = { category: string; message: unknown; location: unknown };

const importing = (file: string, source: string): Case => ({
	file,
	code: `import { thing } from "${source}";\nconsole.log(thing);\n`,
});

const forbidden: [decision: string, Case][] = [
	["F6", importing("shared/api.ts", "hono")],
	["F6", importing("shared/api.ts", "node:fs")],
	["F6", importing("shared/api.ts", "../server/config.ts")],
	["F6", importing("web/live/call.ts", "../../server/http/routes.ts")],
	["F7", importing("web/live/call.ts", "hono/client")],
	["F8", importing("server/home/home-state.ts", "node:fs")],
	["F8", importing("server/home/home-state.ts", "../db/schema.ts")],
	["F8", importing("server/home/devices/lock.ts", "../../http/routes.ts")],
	["F8", importing("server/home/devices/lock.ts", "better-sqlite3")],
	["F7", importing("server/http/routes.ts", "better-sqlite3")],
	["F7", importing("server/http/routes.ts", "home-assistant-js-websocket")],
	["F7", importing("server/home-assistant/commands.ts", "hono")],
	["F7", importing("server/journal/recorder.ts", "@hono/node-server")],
	["F7", importing("server/unifi/client.ts", "drizzle-orm/better-sqlite3")],
	["F7", importing("server/main.ts", "hono")],
	["F6", importing("server/main.ts", "../web/main.tsx")],
	[
		"F8",
		{
			file: "server/home/network.ts",
			code: 'export const load = () => fetch("http://localhost");\n',
		},
	],
	[
		"F6",
		{
			file: "web/live/types.ts",
			code: 'import type { Routes } from "../../server/http/routes.ts";\nexport type R = Routes;\n',
		},
	],
];

const allowed: Case[] = [
	importing("shared/api.ts", "zod"),
	importing("shared/api.ts", "./devices.ts"),
	importing("web/live/call.ts", "#shared/api.ts"),
	importing("web/features/lighting/lighting-card.tsx", "shanty-ui"),
	importing("server/home/home-state.ts", "./devices/index.ts"),
	importing("server/home/devices/lock.ts", "./define-device.ts"),
	importing("server/home/devices/index.ts", "../home-state.ts"),
	importing("server/home/devices/lock.ts", "#shared/devices.ts"),
	importing("server/http/routes.ts", "hono"),
	importing("server/http/routes.ts", "../home/home-state.ts"),
	importing("server/home-assistant/client.ts", "home-assistant-js-websocket"),
	importing("server/journal/recorder.ts", "drizzle-orm"),
	importing("server/main.ts", "./http/routes.ts"),
];

/** Lints every case in one run, and returns the boundary errors of each. */
function lint(cases: Case[]): string[][] {
	const folder = mkdtempSync(join(tmpdir(), "okaeri-boundaries-"));
	try {
		copyFileSync(join(root, "biome.json"), join(folder, "biome.json"));
		const paths = cases.map(({ file, code }, index) => {
			const path = file.replace(/(\.tsx?)$/, `-${index}$1`);
			mkdirSync(dirname(join(folder, path)), { recursive: true });
			writeFileSync(join(folder, path), code);
			return path;
		});
		const result = spawnSync(
			join(root, "node_modules/.bin/biome"),
			[
				"lint",
				"--reporter=json",
				"--max-diagnostics=none",
				"--vcs-enabled=false",
				".",
			],
			{ cwd: folder, encoding: "utf8" },
		);
		const report = JSON.parse(result.stdout) as {
			summary: { unchanged: number };
			diagnostics: Diagnostic[];
		};
		// Guards against a configuration that would silently skip the files.
		expect(report.summary.unchanged).toBeGreaterThanOrEqual(cases.length);
		const errors = report.diagnostics
			.filter(({ category }) => category.includes("noRestricted"))
			.map((diagnostic) => JSON.stringify(diagnostic));
		return paths.map((path) => errors.filter((error) => error.includes(path)));
	} finally {
		rmSync(folder, { recursive: true });
	}
}

describe("import boundaries", () => {
	const results = lint([
		...forbidden.map(([, example]) => example),
		...allowed,
	]);

	it.each(
		forbidden.map(([decision, example], index) => ({
			decision,
			...example,
			errors: results[index],
		})),
	)("$decision: $file rejects $code", ({ decision, errors }) => {
		// Biome leaves the custom message of a restricted global out of its JSON.
		expect(errors?.join()).toMatch(
			new RegExp(`${decision} :|noRestrictedGlobals`),
		);
	});

	it.each(
		allowed.map((example, index) => ({
			...example,
			errors: results[forbidden.length + index],
		})),
	)("$file accepts $code", ({ errors }) => {
		expect(errors).toEqual([]);
	});
});
