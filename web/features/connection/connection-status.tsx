import { useHomeStore } from "../../live/home-store.ts";
import { connectionMessage } from "./connection-message.ts";

export function ConnectionStatus() {
	const message = useHomeStore(connectionMessage);
	return (
		// Always present, so that screen readers announce what appears in it.
		<div role="status">
			{message && (
				<p className="relative isolate mb-4 flex items-center gap-x-3 overflow-hidden rounded-4xl border-3 border-primary px-4 py-3 surface-texture">
					<WarningIcon />
					{message}
				</p>
			)}
		</div>
	);
}

function WarningIcon() {
	return (
		<svg
			viewBox="0 0 24 24"
			className="size-6 shrink-0 fill-warning stroke-primary"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d="M12 3 2 20.5h20Z" />
			<path d="M12 10v4.5M12 17.4v.1" />
		</svg>
	);
}
