import { expect, it } from "vitest";
import { afterAnswer, describeRequest, isSettled } from "./door.ts";

const pending = { from: "unlocked", result: "pending" } as const;

it("waits for the lock itself to say that it is locked", () => {
	expect(isSettled(pending, "unlocked")).toBe(false);
	expect(isSettled(pending, "locking")).toBe(false);
	expect(isSettled(pending, "unknown")).toBe(false);
	expect(isSettled(pending, "locked")).toBe(true);
	expect(isSettled(pending, "jammed")).toBe(true);
	expect(isSettled({ ...pending, from: "jammed" }, "jammed")).toBe(false);
});

it("keeps waiting after an accepted or unanswered command", () => {
	expect(afterAnswer(pending, null)).toEqual(pending);
	expect(afterAnswer(pending, "unconfirmed")).toEqual(pending);
	expect(describeRequest(pending)).toBeNull();
});

it("says at once that nothing will happen", () => {
	const failed = afterAnswer(pending, "disconnected");
	expect(describeRequest(failed)).toContain("rien n’a été envoyé");
});

it("warns about a lock that says nothing, without calling it a failure", () => {
	const warning = describeRequest({ ...pending, result: "late" });
	expect(warning).toContain("pas été confirmé");
	expect(warning).not.toMatch(/échou|échec/i);
});
