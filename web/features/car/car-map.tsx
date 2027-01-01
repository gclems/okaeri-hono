import { useEffect, useRef, useState } from "react";
import type { Car } from "#shared/devices.ts";
import type { LeafletMap } from "./leaflet-map.ts";
import { useUserPosition } from "./user-position.ts";

type Props = {
	coordinates: NonNullable<Car["coordinates"]>;
	isCharging: boolean;
};

export function CarMap({
	coordinates: { latitude, longitude },
	isCharging,
}: Props) {
	const container = useRef<HTMLDivElement>(null);
	const [map, setMap] = useState<LeafletMap | null>(null);
	const [hasFailed, setHasFailed] = useState(false);
	const user = useUserPosition();

	useEffect(() => {
		let isGone = false;
		let created: LeafletMap | undefined;
		import("./leaflet-map.ts").then(
			({ createLeafletMap }) => {
				if (isGone || !container.current) return;
				created = createLeafletMap(container.current);
				setMap(created);
			},
			() => isGone || setHasFailed(true),
		);
		return () => {
			isGone = true;
			setMap(null);
			created?.destroy();
		};
	}, []);

	useEffect(() => {
		map?.show({ car: { latitude, longitude }, isCharging, user });
	}, [map, latitude, longitude, isCharging, user]);

	return (
		<section
			aria-label="Position de la voiture"
			className="isolate h-48 overflow-hidden rounded-xl border border-primary @lg:h-auto @lg:min-h-48 @lg:flex-1"
		>
			{hasFailed ? (
				<p className="flex h-full items-center justify-center p-4 text-sm">
					Carte indisponible
				</p>
			) : (
				<div ref={container} className="size-full" />
			)}
		</section>
	);
}
