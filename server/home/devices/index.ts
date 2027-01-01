import { aqaraClimateSensor } from "./aqara-climate-sensor.ts";
import { aqaraDoorLock } from "./aqara-door-lock.ts";
import type { DeviceDefinition } from "./define-device.ts";
import { hueLightBulb } from "./hue-light-bulb.ts";
import { hueSwitch } from "./hue-switch.ts";
import { lixeeZlinky } from "./lixee-zlinky.ts";
import { meteoFranceWeather } from "./meteo-france-weather.ts";
import { renault4 } from "./renault-4.ts";

/** Every device Okaeri recognizes. Only one can display a given device. */
export const devices: DeviceDefinition[] = [
	hueLightBulb,
	hueSwitch,
	aqaraClimateSensor,
	aqaraDoorLock,
	lixeeZlinky,
	renault4,
	meteoFranceWeather,
];
