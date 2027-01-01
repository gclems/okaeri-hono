export type Theme = "day" | "night";

const parisHour = new Intl.DateTimeFormat("en-GB", {
	hour: "2-digit",
	hourCycle: "h23",
	timeZone: "Europe/Paris",
});

/**
 * Day from 7:00 to 19:00 in Paris, wherever the device thinks it is (F14).
 * `index.html` applies the same rule before the first paint.
 */
export function themeAt(date: Date): Theme {
	const hour = Number(parisHour.format(date));
	return hour >= 7 && hour < 19 ? "day" : "night";
}

const CHECK_INTERVAL_MS = 10_000;

/** Applies the theme now, then as soon as it changes. Returns how to stop. */
export function followTheme(apply: (theme: Theme) => void): () => void {
	let current: Theme | null = null;
	const check = () => {
		const theme = themeAt(new Date());
		if (theme !== current) apply(theme);
		current = theme;
	};
	check();
	// Short checks rather than one long wait, which a sleeping tablet would miss.
	const timer = setInterval(check, CHECK_INTERVAL_MS);
	return () => clearInterval(timer);
}
