import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		include: ["tests/**/*.test.ts", "web/**/*.test.ts"],
		// It imports style sheets, which Node alone cannot read.
		server: { deps: { inline: ["shanty-ui"] } },
	},
});
