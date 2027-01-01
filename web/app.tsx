import { ShantyRoot } from "shanty-ui";
import { ConnectionStatus } from "./features/connection/connection-status.tsx";
import { DoorCard } from "./features/door/door-card.tsx";
import { LightingCard } from "./features/lighting/lighting-card.tsx";

export function App() {
	return (
		<ShantyRoot toast tooltip>
			<main className="min-h-dvh p-2 md:p-4">
				<h1 className="sr-only">Okaeri</h1>
				<ConnectionStatus />
				<div className="grid grid-cols-1 content-start gap-4 md:grid-cols-2 lg:grid-cols-3">
					<LightingCard />
					<DoorCard />
				</div>
			</main>
		</ShantyRoot>
	);
}
