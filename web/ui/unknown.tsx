import { UNKNOWN } from "./format.ts";

/** What is not known (C8), said out loud by screen readers. */
export function Unknown() {
	return (
		<>
			<span aria-hidden="true">{UNKNOWN}</span>
			<span className="sr-only">inconnu</span>
		</>
	);
}
