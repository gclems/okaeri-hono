import { Card, cn } from "shanty-ui";
import { useHomeStore } from "../../live/home-store.ts";
import { formatNumber } from "../../ui/format.ts";
import { Measure } from "../../ui/measure.tsx";
import { SlidingViews } from "../../ui/sliding-views.tsx";
import { useNow } from "../../ui/use-now.ts";
import {
	describePeriod,
	formatAge,
	missingRateMessage,
	rateAgeInSeconds,
	toByteRate,
} from "./network.ts";
import router from "./router.webp";

export function NetworkCard() {
	return (
		<Card>
			<Card.Header
				title={
					<>
						<img src={router} alt="" />
						Réseau
					</>
				}
			/>
			<Card.Body>
				{/* The QR code of the Wi-Fi will be the second view. */}
				<SlidingViews
					current="rates"
					views={[{ id: "rates", content: <Rates /> }]}
				/>
			</Card.Body>
		</Card>
	);
}

function Rates() {
	const network = useHomeStore((state) => state.network);
	const message = missingRateMessage(network);
	const rate = network?.rate;
	return (
		// As high without a rate, so that the first one moves nothing.
		<div className="min-h-36 text-xs">
			{message && <p className="text-base">{message}</p>}
			{rate && (
				<>
					<Rate
						label="Descendant"
						className="bg-download"
						current={rate.download}
						average={rate.averageDownload}
					/>
					<Rate
						label="Montant"
						className="bg-upload"
						current={rate.upload}
						average={rate.averageUpload}
					/>
					<p className="mt-4 text-right">{describePeriod(rate.coveredMs)}</p>
					<Age />
				</>
			)}
		</div>
	);
}

type RateProps = {
	label: string;
	/** Of the disc. */
	className: string;
	current: number;
	average: number;
};

function Rate({ label, className, current, average }: RateProps) {
	const { value, unit } = toByteRate(average);
	return (
		<>
			<p className="flex items-baseline gap-x-2">
				{/* These colors are too light for a text in the day theme. */}
				<span
					className={cn(
						"size-3 self-center rounded-full border-2 border-foreground",
						className,
					)}
				/>
				<span className="font-semibold">{label}</span>
				<span className="flex-1 border-b border-dotted" />
				<Measure
					measurement={toByteRate(current)}
					decimals={2}
					className="text-base"
				/>
			</p>
			<p className="text-right">
				moy. <span className="text-metric">{formatNumber(value, 2)}</span>
				&nbsp;{unit}
			</p>
		</>
	);
}

/** Apart, because it changes each second. */
function Age() {
	const network = useHomeStore((state) => state.network);
	const seconds = useNow(() => rateAgeInSeconds(network, performance.now()));
	return (
		<p className="text-right">
			Mis à jour il y a{" "}
			<span className="tabular-nums">{formatAge(seconds)}</span>
		</p>
	);
}
