import { cn } from "shanty-ui";
import type { Measurement } from "#shared/devices.ts";
import { formatNumber } from "./format.ts";
import { RollingNumber } from "./rolling-number.tsx";
import { Unknown } from "./unknown.tsx";

type Props = {
	measurement: Measurement | null;
	decimals?: number;
	/** Whether the digits roll when the value changes. */
	isRolling?: boolean;
	/** Of the number, whose size differs from the one of its unit. */
	className?: string;
};

export function Measure({
	measurement,
	decimals,
	isRolling,
	className,
}: Props) {
	const text = measurement && formatNumber(measurement.value, decimals);
	return (
		<span className="whitespace-nowrap">
			<span className={cn("text-metric font-semibold", className)}>
				{measurement === null && <Unknown />}
				{measurement && text && isRolling ? (
					<RollingNumber value={measurement.value} text={text} />
				) : (
					text
				)}
			</span>
			{measurement?.unit && (
				<span className="text-sm">&nbsp;{measurement.unit}</span>
			)}
		</span>
	);
}
