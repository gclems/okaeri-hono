import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { devices } from "../../../../server/home/devices/index.ts";

const folder = join(import.meta.dirname, "../../../../server/home/devices");
const shared = ["define-device.ts", "index.ts", "readers.ts"];

it("F5: each file is one type of device, and is in the list", async () => {
	const files = readdirSync(folder).filter((file) => !shared.includes(file));
	const definitions = await Promise.all(
		files.map(async (file) => Object.values(await import(join(folder, file)))),
	);
	expect(files).not.toEqual([]);
	for (const exported of definitions) expect(exported).toHaveLength(1);
	expect(new Set(definitions.flat())).toEqual(new Set(devices));
	expect(devices).toHaveLength(files.length);
	for (const definition of devices) {
		expect(Object.keys(definition).toSorted()).toEqual([
			"entities",
			"journal",
			"matches",
			"project",
		]);
	}
});
