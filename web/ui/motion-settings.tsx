import {
	AnimatePresence,
	domMin,
	LazyMotion,
	MotionConfig,
	MotionConfigContext,
} from "motion/react";
import { type ReactNode, useContext } from "react";
import { useReducedMotion } from "./use-reduced-motion.ts";

/**
 * Loads the part of Motion that is used here: `m` components that come, change
 * and leave. `reducedMotion` would still fade: nothing at all is animated here.
 */
export function MotionSettings({ children }: { children: ReactNode }) {
	const isStill = useReducedMotion();
	return (
		<LazyMotion features={domMin} strict>
			<MotionConfig skipAnimations={isStill}>{children}</MotionConfig>
		</LazyMotion>
	);
}

type PresenceProps = {
	/** False for no entrance of what is there first. */
	initial?: boolean;
	children: ReactNode;
};

/**
 * What can leave with an animation. Motion only reads the settings above when a
 * component mounts: it starts afresh when they change.
 */
export function Presence({ initial = true, children }: PresenceProps) {
	const { skipAnimations } = useContext(MotionConfigContext);
	return (
		<AnimatePresence key={String(skipAnimations)} initial={initial}>
			{children}
		</AnimatePresence>
	);
}
