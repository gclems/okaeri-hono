import { Card } from "shanty-ui";
import { useShallow } from "zustand/react/shallow";
import { selectIsHomeKnown, useHomeStore } from "../../live/home-store.ts";
import { selectDevices } from "../../live/select-devices.ts";
import { Measure } from "../../ui/measure.tsx";
import energy from "./energy.webp";

const selectMeters = selectDevices("electricity_meter");

export function EnergyCard() {
	const meters = useHomeStore(useShallow(selectMeters));
	const isHomeKnown = useHomeStore(selectIsHomeKnown);
	return (
		<Card>
			<Card.Header
				title={
					<>
						<img src={energy} alt="" />
						Énergie
					</>
				}
			/>
			<Card.Body>
				{meters.length === 0 && (
					<p>{isHomeKnown ? "Aucun compteur." : "En attente du compteur…"}</p>
				)}
				{meters.map((meter) => (
					<div key={meter.id} className="space-y-2">
						<p className="text-center">
							<span className="sr-only">Puissance apparente</span>
							<Measure measurement={meter.apparentPower} className="text-3xl" />
						</p>
						<p className="flex items-baseline gap-x-2">
							<span className="text-xs">Conso. totale</span>
							<span className="flex-1 border-b border-dotted" />
							<Measure measurement={meter.consumption} decimals={1} />
						</p>
					</div>
				))}
			</Card.Body>
		</Card>
	);
}
