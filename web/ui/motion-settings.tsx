import {
	domMin,
	LazyMotion,
	MotionConfig,
	useReducedMotion,
} from "motion/react";
import type { ReactNode } from "react";

/**
 * Loads the part of Motion that is used here: `m` components that come, change
 * and leave. `reducedMotion` would still fade: nothing at all is animated here.
 */
export function MotionSettings({ children }: { children: ReactNode }) {
	const isStill = useReducedMotion() === true;
	return (
		<LazyMotion features={domMin} strict>
			<MotionConfig skipAnimations={isStill}>{children}</MotionConfig>
		</LazyMotion>
	);
}
