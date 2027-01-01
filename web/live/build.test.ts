import { afterEach, beforeEach, expect, it, vi } from "vitest";
import page from "../index.html?raw";
import { reloadIfOutdated } from "./build.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function createPage(buildId: string) {
	const content = new Map<string, string>();
	const reload = vi.fn();
	return {
		buildId,
		reload,
		storage: () => ({
			getItem: (key: string) => content.get(key) ?? null,
			setItem: (key: string, value: string) => void content.set(key, value),
		}),
	};
}

it("keeps a page that is up to date", () => {
	const current = createPage("one");
	expect(reloadIfOutdated("one", current)).toBe(false);
	expect(current.reload).not.toHaveBeenCalled();
});

it("reloads an old page once, then insists from time to time", () => {
	const old = createPage("one");
	expect(reloadIfOutdated("two", old)).toBe(true);
	// The reload brought the same page back.
	expect(reloadIfOutdated("two", old)).toBe(false);
	expect(old.reload).toHaveBeenCalledOnce();
	vi.advanceTimersByTime(10 * 60_000);
	expect(reloadIfOutdated("two", old)).toBe(true);
});

it("reloads again for yet another version", () => {
	const old = createPage("one");
	reloadIfOutdated("two", old);
	expect(reloadIfOutdated("three", old)).toBe(true);
});

it("does not reload without a memory to prevent a loop", () => {
	const old = createPage("one");
	const storage = () => {
		throw new Error("Storage is disabled");
	};
	expect(reloadIfOutdated("two", { ...old, storage })).toBe(false);
	expect(old.reload).not.toHaveBeenCalled();
});

it("finds its version in the page", () => {
	expect(page).toContain('name="okaeri-build" content="%OKAERI_BUILD_ID%"');
});
