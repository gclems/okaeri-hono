import type { Sun } from "../../../server/sun/sun.ts";

/** For tests that have nothing to say about the sun. */
export const noSun: Pick<Sun, "phases" | "subscribe"> = {
	phases: () => [],
	subscribe: () => () => {},
};
