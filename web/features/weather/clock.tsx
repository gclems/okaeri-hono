import { useNow } from "../../ui/use-now.ts";
import { formatFullDate, formatTime } from "./dates.ts";

/** The date and the time in Paris. Rendered once a minute, and alone. */
export function Clock() {
	const date = useNow(formatFullDate);
	const [hours, minutes] = useNow(formatTime).split(":");
	return (
		<div className="text-center @md:text-right">
			<div className="text-metric">{date}</div>
			<time className="text-metric text-2xl font-bold">
				{hours}
				<span className="motion-safe:animate-blink">:</span>
				{minutes}
			</time>
		</div>
	);
}
