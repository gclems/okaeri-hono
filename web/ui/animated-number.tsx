import { animate, useMotionValue, useTransform } from "motion/react";
import * as m from "motion/react-m";
import { useEffect } from "react";
import { useReducedMotion } from "./use-reduced-motion.ts";

/**
 * A whole number that counts up or down to its new value. Screen readers would
 * read the steps in between: give them the value beside it.
 */
export function AnimatedNumber({ value }: { value: number }) {
	const isStill = useReducedMotion();
	const current = useMotionValue(value);
	const text = useTransform(() => String(Math.round(current.get())));
	useEffect(() => {
		const controls = animate(current, value, isStill ? { duration: 0 } : {});
		return () => controls.stop();
	}, [current, value, isStill]);
	return <m.span aria-hidden="true">{text}</m.span>;
}
