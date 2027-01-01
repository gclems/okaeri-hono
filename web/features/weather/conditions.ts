import clearDay from "@meteocons/svg/fill/clear-day.svg";
import clearNight from "@meteocons/svg/fill/clear-night.svg";
import cloudy from "@meteocons/svg/fill/cloudy.svg";
import extremeRain from "@meteocons/svg/fill/extreme-rain.svg";
import fog from "@meteocons/svg/fill/fog.svg";
import hail from "@meteocons/svg/fill/hail.svg";
import hurricane from "@meteocons/svg/fill/hurricane.svg";
import notAvailable from "@meteocons/svg/fill/not-available.svg";
import partlyCloudyDay from "@meteocons/svg/fill/partly-cloudy-day.svg";
import rain from "@meteocons/svg/fill/rain.svg";
import sleet from "@meteocons/svg/fill/sleet.svg";
import snow from "@meteocons/svg/fill/snow.svg";
import thunderstorms from "@meteocons/svg/fill/thunderstorms.svg";
import thunderstormsOvercast from "@meteocons/svg/fill/thunderstorms-overcast.svg";
import wind from "@meteocons/svg/fill/wind.svg";
import type { WeatherCondition } from "#shared/devices.ts";

type Display = { label: string; icon: string };

const displays: Record<WeatherCondition, Display> = {
	sunny: { label: "Ensoleillé", icon: clearDay },
	"clear-night": { label: "Ciel dégagé", icon: clearNight },
	partlycloudy: { label: "Partiellement nuageux", icon: partlyCloudyDay },
	cloudy: { label: "Nuageux", icon: cloudy },
	fog: { label: "Brouillard", icon: fog },
	windy: { label: "Venteux", icon: wind },
	"windy-variant": { label: "Venteux", icon: wind },
	rainy: { label: "Pluvieux", icon: rain },
	pouring: { label: "Fortes pluies", icon: extremeRain },
	lightning: { label: "Orageux", icon: thunderstorms },
	"lightning-rainy": {
		label: "Orages et pluie",
		icon: thunderstormsOvercast,
	},
	hail: { label: "Grêle", icon: hail },
	snowy: { label: "Neigeux", icon: snow },
	"snowy-rainy": { label: "Neige et pluie", icon: sleet },
	exceptional: { label: "Conditions exceptionnelles", icon: hurricane },
};

export const describeCondition = (condition: WeatherCondition | null) =>
	condition ? displays[condition] : { label: "Inconnu", icon: notAvailable };
