import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	type ReactNode,
	type TouchEvent,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { cn } from "shanty-ui";
import { placeOf, planScroll, settle, slideAt } from "./carousel-loop.ts";
import { useReducedMotion } from "./use-reduced-motion.ts";

const AUTOPLAY_DELAY_MS = 5_000;
/** Without a scroll event for this long, the slides are at rest. */
const REST_DELAY_MS = 150;

type Slide = { id: string; name: string; content: ReactNode };

type Props = {
	label: string;
	slides: Slide[];
	/** Position of the slide in view. */
	index: number;
	onIndexChange: (index: number) => void;
};

/**
 * Slides that scroll on their own, by touch, or with the buttons below. Nothing
 * moves while a pointer or the keyboard is on it, or when motion is unwanted.
 * The first slide follows the last one: see carousel-loop.ts.
 */
export function Carousel({ label, slides, index, onIndexChange }: Props) {
	const track = useRef<HTMLUListElement>(null);
	const [isPaused, setIsPaused] = useState(false);
	const [isPointed, setIsPointed] = useState(false);
	const [isFocused, setIsFocused] = useState(false);
	const count = slides.length;
	const isLoop = count > 1;
	/** Slide that the buttons or the timer are going to. */
	const goal = useRef<number | null>(null);
	const isHeld = useRef(false);
	const restTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(restTimer.current), []);

	const order = slides.map(({ id }) => id).join();
	const shownId = useRef(slides[index]?.id);
	/** Puts the slide in view back in its place, at once. */
	const realign = () => {
		const same = slides.findIndex(({ id }) => id === shownId.current);
		const slide = same < 0 ? index : same;
		goal.current = null;
		clearTimeout(restTimer.current);
		if (isLoop) jumpTo(track.current, placeOf(slide));
		if (slide !== index) onIndexChange(slide);
	};
	// The same slide stays in view when others come, go or change places.
	// biome-ignore lint/correctness/useExhaustiveDependencies: only when slides come, go or move.
	useLayoutEffect(realign, [order]);
	const realignNow = useRef(realign);
	useEffect(() => {
		shownId.current = slides[index]?.id;
		realignNow.current = realign;
	});
	// And when the width changes, which also stops a scroll on its way.
	const width = useRef(0);
	useEffect(() => {
		if (!track.current) return;
		width.current = widthOf(track.current);
		const observer = new ResizeObserver(([entry]) => {
			const next = entry ? widthOf(entry.target) : 0;
			if (next === width.current) return;
			width.current = next;
			if (next > 0) realignNow.current();
		});
		observer.observe(track.current);
		return () => observer.disconnect();
	}, []);

	const showSlide = (slide: number) => {
		if (!track.current || slide === index) return;
		const { from, to } = planScroll(positionOf(track.current), slide, count);
		if (from !== positionOf(track.current)) jumpTo(track.current, from);
		goal.current = slide;
		onIndexChange(slide);
		track.current.scrollTo({ left: to * widthOf(track.current) });
	};

	const handleScroll = () => {
		if (!isLoop || !track.current || widthOf(track.current) === 0) return;
		// Places have moved: the observer is about to put the slide back.
		if (widthOf(track.current) !== width.current) return;
		// The slides on the way to the goal are not shown one by one.
		if (goal.current === null) {
			onIndexChange(slideAt(positionOf(track.current), count));
		}
		waitForRest();
	};

	const waitForRest = () => {
		clearTimeout(restTimer.current);
		restTimer.current = setTimeout(handleRest, REST_DELAY_MS);
	};

	/** Also leaves a copy for the slide itself, which looks the same. */
	const handleRest = () => {
		if (!isLoop || !track.current || widthOf(track.current) === 0) return;
		// A finger can stay between two slides: wait until it leaves.
		if (isHeld.current) return;
		const position = positionOf(track.current);
		const { slide, jump } = settle(position, goal.current, count);
		goal.current = null;
		if (jump !== null) jumpTo(track.current, jump);
		onIndexChange(slide);
	};

	const handleTouch = ({ target }: TouchEvent) => {
		isHeld.current = true;
		const release = () => {
			isHeld.current = false;
			waitForRest();
		};
		// On the target itself, which still hears of it once out of the page.
		target.addEventListener("touchend", release, { once: true });
		target.addEventListener("touchcancel", release, { once: true });
	};

	const releaseGoal = () => {
		goal.current = null;
	};

	const isUnwanted = useReducedMotion();
	const isStill = !isLoop || isUnwanted || isPaused || isPointed || isFocused;
	// biome-ignore lint/correctness/useExhaustiveDependencies: `showSlide` only depends on these.
	useEffect(() => {
		if (isStill) return;
		const timer = setTimeout(
			() => showSlide((index + 1) % count),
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
				onScroll={handleScroll}
				onPointerDown={releaseGoal}
				onTouchStart={handleTouch}
				onWheel={releaseGoal}
				onKeyDown={releaseGoal}
			>
				{isLoop && <Copy slide={slides.at(-1)} />}
				{slides.map(({ id, content }) => (
					<li key={id} className={slideClassName}>
						{content}
					</li>
				))}
				{isLoop && <Copy slide={slides[0]} />}
			</ul>
			{isLoop && (
				<div className="mt-4 flex flex-wrap items-center justify-center">
					{slides.map(({ id, name }, position) => (
						<button
							key={id}
							type="button"
							className="cursor-pointer rounded-full p-1.5"
							aria-label={`Afficher ${name}`}
							aria-current={position === index}
							onClick={() => showSlide(position)}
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

const slideClassName = "w-full shrink-0 snap-center snap-always";

/** Only to be seen while it passes: it can be neither read nor reached. */
function Copy({ slide }: { slide: Slide | undefined }) {
	return (
		<li className={slideClassName} inert aria-hidden="true">
			{slide?.content}
		</li>
	);
}

/** Exact, unlike `clientWidth`, whose rounding would add up. */
const widthOf = (track: Element) => track.getBoundingClientRect().width;

const positionOf = (track: HTMLElement) => track.scrollLeft / widthOf(track);

function jumpTo(track: HTMLElement | null, position: number): void {
	track?.scrollTo({ left: position * widthOf(track), behavior: "instant" });
}
