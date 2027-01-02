import { RollingNumber } from "../../ui/rolling-number.tsx";
import { useNow } from "../../ui/use-now.ts";
import { formatFullDate, formatTime } from "./dates.ts";

const MINUTE_MS = 60_000;
const readMinute = (now: Date) => Math.floor(now.getTime() / MINUTE_MS);

/** The date and the time in Paris. Rendered once a minute, and alone. */
export function Clock() {
	// Counted since 1970, it always goes forward, even at midnight.
	const minute = useNow(readMinute);
	const now = new Date(minute * MINUTE_MS);
	return (
		<div className="text-center @md:text-right">
			<div className="text-metric">{formatFullDate(now)}</div>
			<time className="text-metric text-2xl font-bold">
				<RollingNumber
					value={minute}
					text={formatTime(now)}
					separatorClassName="motion-safe:animate-blink"
				/>
			</time>
		</div>
	);
}
