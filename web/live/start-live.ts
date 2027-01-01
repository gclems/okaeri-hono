import { api } from "#shared/api.ts";
import { reloadIfOutdated } from "./build.ts";
import { applyMessage, useHomeStore } from "./home-store.ts";
import { followServer } from "./live-stream.ts";

/** Fills the store from the server, and keeps it current. */
export function startLive(): void {
	const buildId =
		document.querySelector<HTMLMetaElement>('meta[name="okaeri-build"]')
			?.content ?? "";
	const stream = followServer({
		openSource: () => new EventSource(api.live.path),
		isReloading: (serverBuildId) =>
			reloadIfOutdated(serverBuildId, {
				buildId,
				storage: () => sessionStorage,
				reload: () => location.reload(),
			}),
		onMessage: (message) =>
			useHomeStore.setState((state) => applyMessage(state, message)),
		onLink: (link) => useHomeStore.setState({ link }),
	});

	// A tablet that wakes up can hold a stream that died during its sleep.
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") stream.wake();
	});
	window.addEventListener("pageshow", stream.wake);
	window.addEventListener("online", stream.wake);
}
