export type Place = { latitude: number; longitude: number };

/** After the last gesture, the map leaves the person alone for a while. */
export const GESTURE_PAUSE_MS = 60_000;

/** About 100 m: the position of a phone never stops moving a little. */
const round = (coordinate: number) => Math.round(coordinate * 1_000) / 1_000;

/** Decides when the map has to move by itself. */
export function createMapView() {
	let shown = "";
	let lastGesture = Number.NEGATIVE_INFINITY;
	return {
		/** The person moved the map, or zoomed. */
		onGesture(): void {
			lastGesture = Date.now();
		},
		/** True when these places are not those the map was last fitted to. */
		shouldFit(car: Place, user: Place | null): boolean {
			const next = [
				car.latitude,
				car.longitude,
				user && round(user.latitude),
				user && round(user.longitude),
			].join();
			if (next === shown || Date.now() - lastGesture < GESTURE_PAUSE_MS) {
				return false;
			}
			shown = next;
			return true;
		},
	};
}
