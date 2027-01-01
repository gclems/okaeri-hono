import { aqaraDoorLock } from "./aqara-door-lock.ts";
import type { DeviceDefinition } from "./define-device.ts";
import { hueLightBulb } from "./hue-light-bulb.ts";

/** Every device Okaeri recognizes. The first one that can display it wins. */
export const devices: DeviceDefinition[] = [hueLightBulb, aqaraDoorLock];
