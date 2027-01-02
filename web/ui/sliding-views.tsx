import type { ReactNode } from "react";
import { cn } from "shanty-ui";

type Props = {
	/** From left to right. */
	views: { id: string; content: ReactNode }[];
	/** Id of the one in view. */
	current: string;
};

/**
 * One view at a time, in the same place: the tallest one gives the height, so
 * that nothing around moves. The others can be neither read nor reached.
 */
export function SlidingViews({ views, current }: Props) {
	const index = views.findIndex(({ id }) => id === current);
	return (
		<div className="grid overflow-hidden">
			{views.map(({ id, content }, position) => (
				<div
					key={id}
					inert={position !== index}
					className={cn(
						"col-start-1 row-start-1 min-w-0 transition duration-150 ease-in-out motion-reduce:transition-none",
						position < index && "-translate-x-full opacity-0",
						position > index && "translate-x-full opacity-0",
					)}
				>
					{content}
				</div>
			))}
		</div>
	);
}
