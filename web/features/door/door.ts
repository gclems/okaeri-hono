import type { CommandFailure } from "#shared/api.ts";
import type { LockStatus } from "#shared/devices.ts";
import { describeFailure } from "../../live/send-command.ts";

/** The lock is mechanical: it takes time to turn, then to say so. */
export const LOCK_CONFIRMATION_MS = 15_000;

/** What became of a press on the button, until the lock itself answers. */
export type LockRequest = {
	/** Status of the lock when the button was pressed. */
	from: LockStatus;
	result: "pending" | "late" | CommandFailure;
};

/** Only the lock can tell that it is locked, or stuck. */
export const isSettled = ({ from }: LockRequest, status: LockStatus): boolean =>
	status !== from && (status === "locked" || status === "jammed");

/**
 * Ends the wait when nothing was sent, or when it was refused. Without an answer,
 * the door may still be locking: the status has until the delay to say so.
 */
export function afterAnswer(
	request: LockRequest,
	failure: CommandFailure | null,
): LockRequest {
	if (failure === null || failure === "unconfirmed") return request;
	return { ...request, result: failure };
}

export function describeRequest({ result }: LockRequest): string | null {
	if (result === "pending") return null;
	return result === "late"
		? "Le verrouillage n’a pas été confirmé. Vérifiez la porte."
		: describeFailure(result);
}
