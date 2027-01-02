import { useState } from "react";
import { Button, cn } from "shanty-ui";
import { api } from "#shared/api.ts";

type Props = {
	/** The button that was pressed disappears: the focus must go elsewhere. */
	onRetry: () => void;
};

/** Asks the server for the code as soon as it is mounted, and not before. */
export function WifiQrCode({ onRetry }: Props) {
	// In the address, so that the browser never shows a previous answer again.
	const [askedAt, setAskedAt] = useState(Date.now);
	const [status, setStatus] = useState<"loading" | "shown" | "failed">(
		"loading",
	);
	return (
		// The same size in every state. White in both themes, for the readers.
		<div className="relative mx-auto aspect-square w-full max-w-72 overflow-hidden rounded-lg border-3 border-primary bg-white text-sm text-black">
			{status !== "failed" && (
				<img
					key={askedAt}
					src={`${api.wifiQrCode.path}?at=${askedAt}`}
					alt="QR code pour rejoindre le Wi-Fi"
					className={cn("size-full", status === "loading" && "opacity-0")}
					onLoad={() => setStatus("shown")}
					onError={() => setStatus("failed")}
				/>
			)}
			<div
				role="status"
				className={cn(
					"absolute inset-0 flex flex-col items-center justify-center gap-y-4 p-4 text-center",
					status === "shown" && "hidden",
				)}
			>
				{status === "loading" && (
					<p className="animate-pulse motion-reduce:animate-none">
						Chargement…
					</p>
				)}
				{status === "failed" && (
					<>
						<p>La console UniFi n’a pas donné l’accès au Wi-Fi.</p>
						<Button
							variant="outlined"
							color="primary"
							className="border-black text-black"
							onClick={() => {
								onRetry();
								setStatus("loading");
								setAskedAt(Date.now());
							}}
						>
							Réessayer
						</Button>
					</>
				)}
			</div>
		</div>
	);
}
