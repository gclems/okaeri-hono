import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Same default as server/config.ts, so that both agree during development.
const buildId = process.env.OKAERI_VERSION || "dev";

export default defineConfig({
	root: "web",
	plugins: [react(), tailwindcss()],
	// Only index.html holds it: other files keep their name, and stay cached.
	define: { "import.meta.env.OKAERI_BUILD_ID": JSON.stringify(buildId) },
	build: { outDir: "../dist", emptyOutDir: true },
	server: {
		proxy: {
			"/api": "http://localhost:3000",
			"/healthz": "http://localhost:3000",
		},
	},
});
