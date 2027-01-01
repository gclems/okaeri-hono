import { useEffect, useState } from "react";
import type { WeatherCondition } from "#shared/devices.ts";
import {
	type HomeStore,
	selectIsHomeKnown,
	useHomeStore,
} from "../../live/home-store.ts";
import { themeAt } from "../../styles/theme.ts";
import { useNow } from "../../ui/use-now.ts";
import cloudyDay from "./backgrounds/cloudy-day.webp";
import cloudyNight from "./backgrounds/cloudy-night.webp";
import partlyCloudyDay from "./backgrounds/partly-cloudy-day.webp";
import partlyCloudyNight from "./backgrounds/partly-cloudy-night.webp";
import rainyDay from "./backgrounds/rainy-day.webp";
import rainyNight from "./backgrounds/rainy-night.webp";
import snowyDay from "./backgrounds/snowy-day.webp";
import snowyNight from "./backgrounds/snowy-night.webp";
import stormDay from "./backgrounds/storm-day.webp";
import stormNight from "./backgrounds/storm-night.webp";
import sunnyDay from "./backgrounds/sunny-day.webp";
import sunnyNight from "./backgrounds/sunny-night.webp";
import {
	type BackgroundName,
	backgroundFor,
	selectWeather,
} from "./weather.ts";

/** Addresses only: an image is downloaded when it is asked for. */
const images: Record<BackgroundName, string> = {
	"sunny-day": sunnyDay,
	"sunny-night": sunnyNight,
	"partly-cloudy-day": partlyCloudyDay,
	"partly-cloudy-night": partlyCloudyNight,
	"cloudy-day": cloudyDay,
	"cloudy-night": cloudyNight,
	"rainy-day": rainyDay,
	"rainy-night": rainyNight,
	"storm-day": stormDay,
	"storm-night": stormNight,
	"snowy-day": snowyDay,
	"snowy-night": snowyNight,
};

const PATIENCE_MS = 5_000;

/** Undefined until the home is loaded: the right answer is about to come. */
const selectCondition = (
	state: HomeStore,
): WeatherCondition | null | undefined =>
	selectWeather(state)?.condition ??
	(selectWeather(state) || selectIsHomeKnown(state) ? null : undefined);

/** The sky outside, behind the whole page, which scrolls over it. */
export function WeatherBackground() {
	const shown = useLoadedImages();
	return (
		// As tall as the screen without its bars, so that it never resizes.
		<div
			className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-lvh"
			aria-hidden="true"
		>
			{shown.map((image) => (
				<div
					key={image}
					className="absolute inset-0 bg-cover transition-opacity duration-1000 motion-reduce:transition-none starting:opacity-0"
					style={{ backgroundImage: `url("${image}")` }}
				/>
			))}
		</div>
	);
}

/** The image to show, above the previous one that it covers little by little. */
function useLoadedImages(): string[] {
	const condition = useHomeStore(selectCondition);
	const theme = useNow(themeAt);
	// An image that failed is asked for again once the server is back.
	const link = useHomeStore((state) => state.link);
	const [shown, setShown] = useState<string[]>([]);
	const [isLate, setIsLate] = useState(false);

	useEffect(() => {
		const timer = setTimeout(() => setIsLate(true), PATIENCE_MS);
		return () => clearTimeout(timer);
	}, []);

	const isNeeded = condition !== undefined || (isLate && shown.length === 0);
	const wanted = isNeeded
		? images[backgroundFor(condition ?? null, theme)]
		: null;
	// biome-ignore lint/correctness/useExhaustiveDependencies: see `link` above.
	useEffect(() => {
		if (!wanted) return;
		let isCurrent = true;
		const image = new Image();
		image.src = wanted;
		image.decode().then(
			() => {
				if (!isCurrent) return;
				setShown((now) =>
					now.at(-1) === wanted ? now : [...now.slice(-1), wanted],
				);
			},
			() => {},
		);
		return () => {
			isCurrent = false;
		};
	}, [wanted, link]);

	return shown;
}
