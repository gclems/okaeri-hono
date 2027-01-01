type Page = {
	/** Version the loaded page was built from. */
	buildId: string;
	/** A function, because reading `sessionStorage` itself can fail. */
	storage: () => Pick<Storage, "getItem" | "setItem">;
	reload: () => void;
};

const KEY = "okaeri-reload";
const RETRY_AFTER_MS = 10 * 60_000;

/**
 * Reloads a page that is not the one the server now serves. If the reload brings
 * the same old page back, from some cache, it is not repeated before a while.
 */
export function reloadIfOutdated(serverBuildId: string, page: Page): boolean {
	if (serverBuildId === page.buildId) return false;
	try {
		const storage = page.storage();
		const [lastBuildId, lastTime] = (storage.getItem(KEY) ?? "").split(" ");
		const elapsed = Date.now() - Number(lastTime);
		if (lastBuildId === serverBuildId && elapsed < RETRY_AFTER_MS) return false;
		storage.setItem(KEY, `${serverBuildId} ${Date.now()}`);
	} catch {
		// Without a memory, nothing would stop a loop.
		return false;
	}
	page.reload();
	return true;
}
