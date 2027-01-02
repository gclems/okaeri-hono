/** Motion waits while nobody looks: what leaves would pile up until then. */
export const isPageHidden = (): boolean =>
	typeof document !== "undefined" && document.hidden;
