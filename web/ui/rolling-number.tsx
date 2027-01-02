import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useState } from "react";
import { cn } from "shanty-ui";
import { isPageHidden } from "./page-hidden.ts";
import { type Direction, roll, show } from "./rolling.ts";
import { useReducedMotion } from "./use-reduced-motion.ts";

type Props = {
	/** Only tells which way to roll. */
	value: number;
	/** The same value, as it is written. */
	text: string;
	/** Of what stands between the digits, such as the colon of a clock. */
	separatorClassName?: string;
};

const transition = { duration: 0.24, ease: [0.4, 0, 0.2, 1] } as const;

const digitVariants = {
	enter: (direction: Direction) => ({
		y: `${direction * 100}%`,
		rotateX: direction * -65,
		opacity: 0,
	}),
	center: { y: "0%", rotateX: 0, opacity: 1 },
	exit: (direction: Direction) => ({
		y: `${direction * -100}%`,
		rotateX: direction * 65,
		opacity: 0,
	}),
};

const folded = { width: 0, opacity: 0 };
const unfolded = { width: "auto", opacity: 1 };

/** Between thousands. On its own, it can come from a much wider font. */
const NARROW_SPACE = "\u202f";

/** Drawn by the style sheet: these characters are not part of the page's text. */
const drawn = "before:content-[attr(data-text)]";

/**
 * A number whose digits roll when it changes. Needs digits of equal widths, as
 * `text-metric` gives. Show what is unknown with something else (C8).
 */
export function RollingNumber({ value, text, separatorClassName }: Props) {
	const [shown, setShown] = useState(() => show(value, text));
	const next = roll(shown, value, text, isPageHidden());
	if (next !== shown) setShown(next);
	if (useReducedMotion()) return text;
	return (
		<span className="relative inline-flex whitespace-pre">
			{/* What is read, selected and copied, over the digits that move. */}
			<span className="absolute inset-y-0 right-0 text-transparent">
				{next.text}
			</span>
			<span className="flex" aria-hidden="true">
				<AnimatePresence initial={false}>
					{next.slots.map(({ id, textId, text, isDigit }) => (
						<m.span
							key={id}
							className="grid overflow-hidden perspective-[8em]"
							initial={folded}
							animate={unfolded}
							exit={folded}
							transition={transition}
						>
							{isDigit ? (
								<RollingDigit
									id={textId}
									digit={text}
									direction={next.direction}
								/>
							) : (
								<span
									className={cn(
										drawn,
										text === NARROW_SPACE && "w-[0.33em]",
										separatorClassName,
									)}
									data-text={text}
								/>
							)}
						</m.span>
					))}
				</AnimatePresence>
			</span>
		</span>
	);
}

function RollingDigit({
	id,
	digit,
	direction,
}: {
	id: number;
	digit: string;
	direction: Direction;
}) {
	return (
		<AnimatePresence initial={false} custom={direction}>
			<m.span
				key={id}
				className={cn(drawn, "col-start-1 row-start-1 backface-hidden")}
				data-text={digit}
				custom={direction}
				variants={digitVariants}
				initial="enter"
				animate="center"
				exit="exit"
				transition={transition}
			/>
		</AnimatePresence>
	);
}
