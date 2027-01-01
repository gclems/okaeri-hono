import type { Device } from "#shared/devices.ts";
import { byName, type Home } from "../../live/select-devices.ts";

const LOW = 20;

type WithBattery = Extract<Device, { battery: number | null }>;
type LowBattery = WithBattery & { battery: number };

/** C8: a battery that is not known is not a low one. */
const hasLowBattery = (device: Device): device is LowBattery =>
	"battery" in device && device.battery !== null && device.battery <= LOW;

/** The lowest first. Compare shallowly to render only on change. */
export const selectLowBatteries = ({ devices }: Pick<Home, "devices">) =>
	[...devices.values()]
		.filter(hasLowBattery)
		.toSorted((a, b) => a.battery - b.battery || byName(a, b));
