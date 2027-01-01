import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "shanty-ui";

const AUTOPLAY_DELAY_MS = 5_000;

type Props = {
	label: string;
	slides: { id: string; name: string; content: ReactNode }[];
	/** Position of the slide in view. */
	index: number;
	onIndexChange: (index: number) => void;
};

/**
 * Slides that scroll on their own, by touch, or with the buttons below. Nothing
 * moves while a pointer or the keyboard is on it, or when motion is unwanted.
 */
export function Carousel({ label, slides, index, onIndexChange }: Props) {
	const track = useRef<HTMLUListElement>(null);
	const [isPaused, setIsPaused] = useState(false);
	const [isPointed, setIsPointed] = useState(false);
	const [isFocused, setIsFocused] = useState(false);
	const count = slides.length;

	const isStill = count < 2 || isPaused || isPointed || isFocused;
	useEffect(() => {
		if (isStill || matchMedia("(prefers-reduced-motion: reduce)").matches) {
			return;
		}
		const timer = setTimeout(
			() => scrollToSlide(track.current, (index + 1) % count),
			AUTOPLAY_DELAY_MS,
		);
		return () => clearTimeout(timer);
	}, [isStill, index, count]);

	return (
		<section
			aria-label={label}
			aria-roledescription="carrousel"
			onPointerEnter={() => setIsPointed(true)}
			onPointerLeave={() => setIsPointed(false)}
			onFocus={({ target }) => setIsFocused(target.matches(":focus-visible"))}
			onBlur={() => setIsFocused(false)}
		>
			<ul
				ref={track}
				className="flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden scroll-smooth scrollbar-none motion-reduce:scroll-auto"
				onScroll={({ currentTarget: { scrollLeft, clientWidth } }) => {
					if (clientWidth > 0) {
						onIndexChange(Math.round(scrollLeft / clientWidth));
					}
				}}
			>
				{slides.map(({ id, content }) => (
					<li key={id} className="w-full shrink-0 snap-center snap-always">
						{content}
					</li>
				))}
			</ul>
			{count > 1 && (
				<div className="mt-4 flex flex-wrap items-center justify-center">
					{slides.map(({ id, name }, position) => (
						<button
							key={id}
							type="button"
							className="cursor-pointer rounded-full p-1.5"
							aria-label={`Afficher ${name}`}
							aria-current={position === index}
							onClick={() => scrollToSlide(track.current, position)}
						>
							<span
								className={cn(
									"block size-3 rounded-full border-2 border-foreground",
									position === index && "bg-foreground",
								)}
							/>
						</button>
					))}
					<button
						type="button"
						className="cursor-pointer rounded-full p-1 motion-reduce:hidden"
						aria-label={
							isPaused ? "Reprendre le défilement" : "Arrêter le défilement"
						}
						onClick={() => setIsPaused(!isPaused)}
					>
						<HugeiconsIcon
							icon={isPaused ? PlayIcon : PauseIcon}
							size="1rem"
							aria-hidden="true"
						/>
					</button>
				</div>
			)}
		</section>
	);
}

function scrollToSlide(track: HTMLElement | null, position: number): void {
	track?.scrollTo({ left: position * track.clientWidth });
}
