import { ShantyRoot } from "shanty-ui";
import { AirConditioningCard } from "./features/air-conditioning/air-conditioning-card.tsx";
import { BatteriesCard } from "./features/batteries/batteries-card.tsx";
import { CarCards } from "./features/car/car-card.tsx";
import { ComfortCard } from "./features/comfort/comfort-card.tsx";
import { ConnectionStatus } from "./features/connection/connection-status.tsx";
import { DoorCard } from "./features/door/door-card.tsx";
import { EnergyCard } from "./features/energy/energy-card.tsx";
import { LightingCard } from "./features/lighting/lighting-card.tsx";
import { NetworkCard } from "./features/network/network-card.tsx";
import { WeatherBackground } from "./features/weather/weather-background.tsx";
import { WeatherCard } from "./features/weather/weather-card.tsx";
import { MotionSettings } from "./ui/motion-settings.tsx";

export function App() {
	return (
		<ShantyRoot toast tooltip>
			<MotionSettings>
				{/* Toasts and dialogs are outside, and stay sharp. */}
				<div className="motion-safe:animate-arrival">
					<WeatherBackground />
					<main className="min-h-dvh p-2 md:p-4">
						<h1 className="sr-only">Okaeri</h1>
						<ConnectionStatus />
						<div className="mb-4 flex justify-end">
							<div className="@container w-full max-w-130 md:w-4/5 lg:w-1/2 2xl:w-1/3">
								<WeatherCard />
							</div>
						</div>
						<div className="flex flex-col gap-4 lg:flex-row lg:items-start">
							<div className="grid min-w-0 flex-1 grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 lg:grid-rows-[auto_1fr]">
								<ComfortCard className="min-w-0" />
								<LightingCard className="min-w-0 md:order-3 md:col-span-2 lg:order-0 lg:col-span-1 lg:col-start-3 lg:row-span-2 lg:row-start-1" />
								<CarCards className="min-w-0 md:order-2 md:col-span-2" />
								<AirConditioningCard className="min-w-0 md:order-1" />
							</div>
							{/* On two columns, a card left alone takes the whole line. */}
							<div className="grid grid-cols-1 gap-4 *:min-w-0 md:grid-cols-2 md:*:last:odd:col-span-2 lg:w-72 lg:shrink-0 lg:grid-cols-1 lg:*:last:odd:col-span-1">
								<DoorCard />
								<BatteriesCard />
								<EnergyCard />
								<NetworkCard />
								{/* JournalCard is ready but hidden, as in Laravel: nothing reads the journal. */}
							</div>
						</div>
					</main>
				</div>
			</MotionSettings>
		</ShantyRoot>
	);
}
