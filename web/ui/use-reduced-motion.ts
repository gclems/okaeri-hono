import { useSyncExternalStore } from "react";

const query = "(prefers-reduced-motion: reduce)";

function subscribe(listener: () => void): () => void {
	const media = matchMedia(query);
	media.addEventListener("change", listener);
	return () => media.removeEventListener("change", listener);
}

/**
 * Whether motion is unwanted. Follows the setting while the page is open, unlike
 * the hook of Motion, which reads it once.
 */
export const useReducedMotion = (): boolean =>
	useSyncExternalStore(
		subscribe,
		() => matchMedia(query).matches,
		() => false,
	);
