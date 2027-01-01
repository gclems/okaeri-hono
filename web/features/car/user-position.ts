import { useEffect, useState } from "react";

export type UserPosition = {
	latitude: number;
	longitude: number;
	/** In meters. */
	accuracy: number;
};

const DENIED = 1;

/**
 * Follows the position of this device, which stays in the browser. Gives null
 * when it is not known, and stops asking once refused. Returns how to stop.
 */
export function followUser(
	geolocation: Geolocation,
	onChange: (position: UserPosition | null) => void,
): () => void {
	const watch = geolocation.watchPosition(
		({ coords: { latitude, longitude, accuracy } }) =>
			onChange({ latitude, longitude, accuracy }),
		({ code }) => {
			onChange(null);
			if (code === DENIED) stop();
		},
		{ enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
	);
	const stop = () => geolocation.clearWatch(watch);
	return stop;
}

/** Null without HTTPS, without permission, or before the first answer. */
export function useUserPosition(): UserPosition | null {
	const [position, setPosition] = useState<UserPosition | null>(null);
	useEffect(() => {
		if (!isSecureContext || !("geolocation" in navigator)) return;
		return followUser(navigator.geolocation, setPosition);
	}, []);
	return position;
}
