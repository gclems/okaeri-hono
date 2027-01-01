import { cn } from "shanty-ui";
import type { Measurement } from "#shared/devices.ts";
import { formatNumber } from "./format.ts";
import { Unknown } from "./unknown.tsx";

type Props = {
	measurement: Measurement | null;
	decimals?: number;
	/** Of the number, whose size differs from the one of its unit. */
	className?: string;
};

export function Measure({ measurement, decimals, className }: Props) {
	return (
		<span className="whitespace-nowrap">
			<span className={cn("text-metric font-semibold", className)}>
				{measurement ? formatNumber(measurement.value, decimals) : <Unknown />}
			</span>
			{measurement?.unit && (
				<span className="text-sm">&nbsp;{measurement.unit}</span>
			)}
		</span>
	);
}
