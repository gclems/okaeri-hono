import type { Device } from "#shared/devices.ts";
import { device as sharedDevice } from "#shared/devices.ts";
import {
	createHomeState,
	type Forecasts,
} from "../../../../server/home/home-state.ts";
import { entity } from "../create-home.ts";
import { type Sample, samples, toState } from "../sample-home.ts";

type Options = {
	/** States that replace those of the sample, by the end of the entity id. */
	values?: Record<string, Sample>;
	/** Ends of the ids of the entities that the device does not have. */
	missing?: string[];
	/** Added by Home Assistant to every entity of a second device. */
	duplicate?: string;
	manufacturer?: string;
	model?: string;
	forecasts?: Forecasts;
};

/** What the screens receive of one sample, or null. */
export function projectSample(
	name: keyof typeof samples,
	{
		values = {},
		missing = [],
		duplicate = "",
		forecasts,
		...overrides
	}: Options = {},
): Device | null {
	const { device, states } = samples[name];
	const endsWith = (id: string) => (ending: string) => id.endsWith(ending);
	const kept = Object.entries(states)
		.filter(([id]) => !missing.some(endsWith(id)))
		.map(([id, sample]): [string, Sample] => {
			const ending = Object.keys(values).find(endsWith(id));
			return [`${id}${duplicate}`, ending ? (values[ending] ?? null) : sample];
		});
	const home = createHomeState({
		onDeviceError: (_, error) => {
			throw error;
		},
	});
	home.setDevices([{ ...device, ...overrides }]);
	home.setEntities(kept.map(([id]) => entity(id, device.id)));
	home.setStates(kept.map(([id, sample]) => toState(id, sample)));
	if (forecasts) home.setForecasts(device.id, forecasts);
	const [projection] = home.snapshot().devices;
	return projection ? sharedDevice.parse(projection) : null;
}

/** The same device, without any state that can be used. */
export const projectSilent = (name: keyof typeof samples, value: string) =>
	projectSample(name, {
		values: Object.fromEntries(
			Object.keys(samples[name].states).map((id) => [id, value]),
		),
	});
