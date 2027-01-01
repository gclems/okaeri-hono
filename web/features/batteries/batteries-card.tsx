import { BatteryEmptyIcon, BatteryLowIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Card } from "shanty-ui";
import { useShallow } from "zustand/react/shallow";
import { useHomeStore } from "../../live/home-store.ts";
import { formatNumber } from "../../ui/format.ts";
import { selectLowBatteries } from "./batteries.ts";
import battery from "./battery.webp";

/** Only there when a battery needs attention. */
export function BatteriesCard() {
	const devices = useHomeStore(useShallow(selectLowBatteries));
	const rooms = useHomeStore((state) => state.rooms);
	if (devices.length === 0) return null;
	return (
		<Card>
			<Card.Header
				title={
					<>
						<img src={battery} alt="" />
						Batteries
					</>
				}
			/>
			<Card.Body>
				<ul className="space-y-2">
					{devices.map((device) => (
						<li
							key={device.id}
							className="flex items-center justify-between gap-x-2"
						>
							<span className="min-w-0 text-xs">
								<span className="block font-bold wrap-anywhere">
									{device.name}
								</span>
								{rooms.find(({ id }) => id === device.roomId)?.name}
							</span>
							<span className="text-metric flex shrink-0 items-center gap-x-1 text-sm font-bold text-destructive">
								{formatNumber(device.battery)}
								<span className="text-xs">%</span>
								<HugeiconsIcon
									icon={device.battery > 5 ? BatteryLowIcon : BatteryEmptyIcon}
									size={28}
									className="-rotate-90"
									aria-hidden="true"
								/>
							</span>
						</li>
					))}
				</ul>
			</Card.Body>
		</Card>
	);
}
