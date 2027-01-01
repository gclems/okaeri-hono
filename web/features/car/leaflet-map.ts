import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { createMapView, type Place } from "./map-view.ts";
import car from "./marker.webp";
import carCharging from "./marker-charging.webp";
import type { UserPosition } from "./user-position.ts";

const STREET_ZOOM = 16;

const toIcon = (iconUrl: string) =>
	L.icon({
		iconUrl,
		iconSize: [40, 40],
		// The tip of the pin, at the bottom.
		iconAnchor: [20, 40],
		className: "drop-shadow-lg",
	});
const carIcon = toIcon(car);
const chargingIcon = toIcon(carCharging);

const toPoint = ({ latitude, longitude }: Place): L.LatLngTuple => [
	latitude,
	longitude,
];

export type CarMapContent = {
	car: Place;
	isCharging: boolean;
	user: UserPosition | null;
};

export type LeafletMap = ReturnType<typeof createLeafletMap>;

/** Imported on demand, because Leaflet is heavy and the map is not urgent. */
export function createLeafletMap(container: HTMLElement) {
	// With a finger, the page scrolls: it takes two to move the map.
	const isTouch = matchMedia("(pointer: coarse)").matches;
	const map = L.map(container, {
		dragging: !isTouch,
		scrollWheelZoom: !isTouch,
		touchZoom: true,
		zoomControl: false,
	});
	L.control
		.zoom({ zoomInTitle: "Zoomer", zoomOutTitle: "Dézoomer" })
		.addTo(map);
	L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
		maxZoom: 19,
		attribution:
			'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
		// The tile servers refuse requests that do not say where they come from.
		referrerPolicy: "strict-origin-when-cross-origin",
	}).addTo(map);

	const view = createMapView();
	let isMovingItself = false;
	map.on("dragstart zoomstart", () => {
		if (!isMovingItself) view.onGesture();
	});
	const resizing = new ResizeObserver(() => map.invalidateSize());
	resizing.observe(container);

	const marker = L.marker([0, 0], {
		icon: carIcon,
		alt: "Voiture",
		interactive: false,
		keyboard: false,
	});
	const accuracy = L.circle([0, 0], {
		...{ radius: 0, color: "#3b82f6", weight: 1, fillOpacity: 0.15 },
		interactive: false,
	});
	const dot = L.circleMarker([0, 0], {
		...{ radius: 7, color: "#ffffff", weight: 2 },
		...{ fillColor: "#3b82f6", fillOpacity: 1 },
		interactive: false,
	});
	const userLayer = L.layerGroup([accuracy, dot]);

	return {
		show({ car, isCharging, user }: CarMapContent): void {
			if (view.shouldFit(car, user)) {
				const places = user ? [car, user] : [car];
				isMovingItself = true;
				map.fitBounds(L.latLngBounds(places.map(toPoint)), {
					paddingTopLeft: [40, 50],
					paddingBottomRight: [40, 30],
					maxZoom: STREET_ZOOM,
					animate: false,
				});
				isMovingItself = false;
			}
			marker.setLatLng(toPoint(car));
			const icon = isCharging ? chargingIcon : carIcon;
			if (marker.getIcon() !== icon) marker.setIcon(icon);
			marker.addTo(map);
			if (user) {
				accuracy.setLatLng(toPoint(user)).setRadius(user.accuracy);
				dot.setLatLng(toPoint(user));
				userLayer.addTo(map);
			} else userLayer.remove();
		},
		destroy(): void {
			resizing.disconnect();
			map.remove();
		},
	};
}
