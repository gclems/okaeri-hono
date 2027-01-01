import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createMapView, GESTURE_PAUSE_MS } from "./map-view.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const car = { latitude: 45, longitude: 3 };
const user = { latitude: 45.01, longitude: 3.01 };

it("moves when the car does, or when the user appears or leaves", () => {
	const view = createMapView();
	expect(view.shouldFit(car, null)).toBe(true);
	expect(view.shouldFit(car, null)).toBe(false);
	expect(view.shouldFit({ ...car, latitude: 45.0001 }, null)).toBe(true);
	expect(view.shouldFit(car, user)).toBe(true);
	expect(view.shouldFit(car, null)).toBe(true);
});

it("ignores a user who barely moves", () => {
	const view = createMapView();
	view.shouldFit(car, user);
	expect(view.shouldFit(car, { ...user, latitude: 45.0101 })).toBe(false);
	expect(view.shouldFit(car, { ...user, latitude: 45.02 })).toBe(true);
});

it("does not fight a person who looks around", () => {
	const view = createMapView();
	view.shouldFit(car, null);
	view.onGesture();
	expect(view.shouldFit(car, user)).toBe(false);
	vi.advanceTimersByTime(GESTURE_PAUSE_MS);
	expect(view.shouldFit(car, user)).toBe(true);
});
