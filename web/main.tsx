import "./styles/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import { startLive } from "./live/start-live.ts";
import { followTheme } from "./styles/theme.ts";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

followTheme((theme) => {
	document.documentElement.dataset.theme = theme;
});
startLive();

createRoot(root).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
