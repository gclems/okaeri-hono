import { Card } from "shanty-ui";
import airConditioning from "./air-conditioning.webp";

/** Nothing to show yet, as in the Laravel version. */
export function AirConditioningCard({ className }: { className?: string }) {
	return (
		<Card className={className}>
			<Card.Header
				title={
					<>
						<img src={airConditioning} alt="" />
						Climatisation
					</>
				}
			/>
			<Card.Body>
				<p className="flex h-full items-center justify-center">Todo</p>
			</Card.Body>
		</Card>
	);
}
