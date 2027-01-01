import { expect, it, vi } from "vitest";
import { followUser } from "./user-position.ts";

function start() {
	const geolocation = {
		watchPosition: vi.fn<Geolocation["watchPosition"]>(() => 7),
		clearWatch: vi.fn(),
		getCurrentPosition: vi.fn(),
	};
	const onChange = vi.fn();
	const stop = followUser(geolocation, onChange);
	const [succeed, fail] = geolocation.watchPosition.mock.calls[0] ?? [];
	return {
		...{ geolocation, onChange, stop },
		succeed: (coords: object) => succeed?.({ coords } as GeolocationPosition),
		fail: (code: number) => fail?.({ code } as GeolocationPositionError),
	};
}

it("keeps only what the map needs", () => {
	const { succeed, onChange } = start();
	succeed({ latitude: 45, longitude: 3, accuracy: 20, speed: 4 });
	expect(onChange).toHaveBeenCalledWith({
		latitude: 45,
		longitude: 3,
		accuracy: 20,
	});
});

it("stops asking once refused, but waits for a position to come back", () => {
	const { fail, onChange, geolocation } = start();
	fail(3);
	fail(2);
	expect(onChange).toHaveBeenLastCalledWith(null);
	expect(geolocation.clearWatch).not.toHaveBeenCalled();
	fail(1);
	expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
});

it("stops with the map", () => {
	const { stop, geolocation } = start();
	stop();
	expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
});
