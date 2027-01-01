import {
	type CSSProperties,
	type PointerEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import { cn } from "shanty-ui";
import type { LightBulb } from "#shared/devices.ts";
import { describeFailure, sendCommand } from "../../live/send-command.ts";
import { useCommand } from "../../live/use-command.ts";
import { useFailureToast } from "../../live/use-failure-toast.ts";
import {
	brightnessAt,
	findChange,
	type Hsb,
	hueAt,
	type Point,
	pointOfHue,
	shadeAt,
	toHsb,
} from "./color.ts";
import { createDelayedAction } from "./delayed-action.ts";

/** After the last key, so that holding an arrow sends a single command. */
const KEYBOARD_DELAY_MS = 600;

/** Share of the wheel, from its center to the middle of its ring. */
const RING_RADIUS = 0.435;
/** A little wider than what is drawn, for fingers. */
const isOnRing = ({ x, y }: Point) => {
	const distance = Math.hypot(x - 0.5, y - 0.5);
	return distance > 0.34 && distance < 0.53;
};

export function BulbColorPicker({
	bulb,
	isDisabled,
}: {
	bulb: LightBulb;
	isDisabled: boolean;
}) {
	const { shown, edit, commit, editWithKeyboard, commitNow, cancel } =
		useBulbColor(bulb, isDisabled);
	const { hue, saturation, brightness } = shown;
	const pure = `hsl(${hue} 100% 50%)`;
	const brightnessSlider = (
		<Slider
			label={`Luminosité de ${bulb.name}`}
			min={1}
			max={100}
			value={brightness}
			unit=" %"
			isDisabled={isDisabled}
			onEdit={(value) => editWithKeyboard({ brightness: value })}
			onLeave={commitNow}
		/>
	);

	if (!bulb.light.supportsColor) {
		const at = ({ x }: Point) => ({ brightness: brightnessAt(x) });
		return (
			<DragArea
				className="h-8 w-48 rounded-full border-3 border-primary bg-linear-to-r from-black to-lighting"
				isDisabled={isDisabled}
				onDrag={(point) => edit(at(point))}
				onDrop={(point) => commit(at(point))}
				onCancel={cancel}
			>
				{brightnessSlider}
				<Thumb at={{ x: 0.06 + (brightness / 100) * 0.88, y: 0.5 }} />
			</DragArea>
		);
	}
	return (
		<DragArea
			className="size-50 rounded-full"
			isDisabled={isDisabled}
			accepts={isOnRing}
			onDrag={(point) => edit({ hue: hueAt(point) })}
			onDrop={(point) => commit({ hue: hueAt(point) })}
			onCancel={cancel}
		>
			<div className="hue-wheel absolute inset-0 rounded-full" />
			<div>
				<Slider
					label={`Teinte de ${bulb.name}`}
					min={0}
					max={359}
					value={hue}
					unit="°"
					isDisabled={isDisabled}
					onEdit={(value) => editWithKeyboard({ hue: value })}
					onLeave={commitNow}
				/>
				<Thumb at={pointOfHue(hue, RING_RADIUS)} color={pure} />
			</div>
			<DragArea
				className="absolute inset-0 m-auto size-24 rounded-md"
				style={{
					background: `linear-gradient(to top, black, transparent), linear-gradient(to right, white, ${pure})`,
				}}
				isDisabled={isDisabled}
				onDrag={(point) => edit(shadeAt(point))}
				onDrop={(point) => commit(shadeAt(point))}
				onCancel={cancel}
			>
				<Slider
					label={`Saturation de ${bulb.name}`}
					min={0}
					max={100}
					value={saturation}
					unit=" %"
					isDisabled={isDisabled}
					onEdit={(value) => editWithKeyboard({ saturation: value })}
					onLeave={commitNow}
				/>
				{brightnessSlider}
				<Thumb at={{ x: saturation / 100, y: 1 - brightness / 100 }} />
			</DragArea>
		</DragArea>
	);
}

/**
 * What the picker shows: the bulb, except while a finger or a key moves it, and
 * until the bulb follows. Meanwhile, the stream does not move the thumbs.
 */
function useBulbColor({ id, name, light }: LightBulb, isDisabled: boolean) {
	const actual = toHsb(light);
	const [draft, setDraft] = useState<Hsb | null>(null);
	const [isEditing, setIsEditing] = useState(false);
	const [keyboard] = useState(() => createDelayedAction(KEYBOARD_DELAY_MS));
	const warn = useFailureToast();
	const { isPending, send } = useCommand({
		current: `${light.color} ${light.brightness}`,
		onFailure: ({ error }) => warn(name, describeFailure(error)),
	});
	const shown = draft && (isEditing || isPending) ? draft : actual;

	function edit(change: Partial<Hsb>): Hsb {
		const next = { ...shown, ...change };
		keyboard.cancel();
		setIsEditing(true);
		setDraft(next);
		return next;
	}

	function cancel(): void {
		keyboard.cancel();
		setIsEditing(false);
	}

	function commitDraft(next: Hsb): void {
		cancel();
		const change = findChange(actual, next);
		if (isDisabled || !change) return;
		setDraft(next);
		void send(() => sendCommand("setBulbColor", id, change));
	}

	// The bulb may have changed since the last key.
	const commitLatest = useRef(commitDraft);
	useEffect(() => {
		commitLatest.current = commitDraft;
	});

	return {
		shown,
		edit,
		cancel,
		commit: (change: Partial<Hsb>) => commitDraft({ ...shown, ...change }),
		editWithKeyboard(change: Partial<Hsb>): void {
			const next = edit(change);
			keyboard.schedule(() => commitLatest.current(next));
		},
		// Pressing the wheel takes the focus from a slider: nothing is left to send
		// then, and only releasing the pointer commits.
		commitNow: keyboard.flush,
	};
}

/** Tells where the pointer is, from pressing to releasing, even outside. */
function DragArea({
	className,
	style,
	isDisabled,
	accepts = () => true,
	onDrag,
	onDrop,
	onCancel,
	children,
}: {
	className: string;
	style?: CSSProperties;
	isDisabled: boolean;
	accepts?: (point: Point) => boolean;
	onDrag: (point: Point) => void;
	onDrop: (point: Point) => void;
	onCancel: () => void;
	children: ReactNode;
}) {
	const pointerId = useRef<number | null>(null);

	function locate(event: PointerEvent<HTMLDivElement>): Point {
		const box = event.currentTarget.getBoundingClientRect();
		return {
			x: (event.clientX - box.left) / box.width,
			y: (event.clientY - box.top) / box.height,
		};
	}

	return (
		<div
			className={cn(
				"relative touch-none",
				isDisabled ? "opacity-50" : "cursor-pointer",
				className,
			)}
			style={style}
			onPointerDown={(event) => {
				const point = locate(event);
				if (isDisabled || event.button !== 0 || !event.isPrimary) return;
				if (!accepts(point)) return;
				// The wheel lies under the square.
				event.stopPropagation();
				event.currentTarget.setPointerCapture(event.pointerId);
				pointerId.current = event.pointerId;
				onDrag(point);
			}}
			onPointerMove={(event) => {
				if (pointerId.current === event.pointerId) onDrag(locate(event));
			}}
			onPointerUp={(event) => {
				if (pointerId.current !== event.pointerId) return;
				pointerId.current = null;
				onDrop(locate(event));
			}}
			onPointerCancel={(event) => {
				if (pointerId.current !== event.pointerId) return;
				pointerId.current = null;
				onCancel();
			}}
		>
			{children}
		</div>
	);
}

/** For keyboards and screen readers. Its thumb is the next element. */
function Slider({
	label,
	min,
	max,
	value,
	unit,
	isDisabled,
	onEdit,
	onLeave,
}: {
	label: string;
	min: number;
	max: number;
	value: number;
	unit: string;
	isDisabled: boolean;
	onEdit: (value: number) => void;
	onLeave: () => void;
}) {
	const rounded = Math.round(value);
	return (
		<input
			type="range"
			className="peer sr-only"
			aria-label={label}
			aria-valuetext={`${rounded}${unit}`}
			min={min}
			max={max}
			value={rounded}
			disabled={isDisabled}
			onChange={(event) => onEdit(event.target.valueAsNumber)}
			onBlur={onLeave}
		/>
	);
}

function Thumb({ at: { x, y }, color }: { at: Point; color?: string }) {
	return (
		<span
			className="pointer-events-none absolute size-6 -translate-1/2 rounded-full border-3 border-white shadow-[0_0_0_2px_black,inset_0_0_0_1px_black] peer-focus-visible:size-8"
			style={{
				left: `${x * 100}%`,
				top: `${y * 100}%`,
				backgroundColor: color,
			}}
		/>
	);
}
