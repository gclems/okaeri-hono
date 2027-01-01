import { Card, ShantyRoot } from "shanty-ui";

export function App() {
	return (
		<ShantyRoot toast tooltip>
			<main className="flex min-h-screen items-center justify-center p-4">
				<Card className="w-full max-w-sm">
					<Card.Header title="Okaeri" />
					<Card.Body>Le tableau de bord arrive bientôt.</Card.Body>
				</Card>
			</main>
		</ShantyRoot>
	);
}
