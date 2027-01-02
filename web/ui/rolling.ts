/** One place of a written number: a single digit, or what stands between them. */
export type Slot = { key: string; text: string; isDigit: boolean };

const isNumber = (part: string) => /^\d/.test(part);

/**
 * Cuts a text so that each digit keeps its place when the number changes. Places
 * are counted from the right: from 99 to 100, the units roll and a hundred comes
 * in on the left. Each group of digits counts on its own, as in "1 h 05".
 */
export function toSlots(text: string): Slot[] {
	const parts = text.match(/\d+|\D+/g) ?? [];
	let groupsLeft = parts.filter(isNumber).length;
	return parts.flatMap((part): Slot[] => {
		if (!isNumber(part)) {
			// The sign stays in front, however many digits follow.
			const key = part === "-" ? part : `${groupsLeft}${part}`;
			return [{ key, text: part, isDigit: false }];
		}
		groupsLeft -= 1;
		return Array.from(part, (digit, index) => ({
			key: `${groupsLeft}.${part.length - index}`,
			text: digit,
			isDigit: true,
		}));
	});
}

/** 1 when digits go up, -1 when they go down. */
export type Direction = 1 | -1;

/** `id` names the place, and `textId` what it holds: see `roll`. */
export type ShownSlot = Slot & { id: number; textId: number };

export type Shown = {
	value: number;
	text: string;
	direction: Direction;
	slots: ShownSlot[];
	/** The next id to give. */
	nextId: number;
};

/** What to show first, at rest. */
export const show = (value: number, text: string): Shown =>
	roll({ value, text: "", direction: 1, slots: [], nextId: 0 }, value, text);

/**
 * What to show next. The same object when nothing has to move. What appears
 * always gets a new id, even a digit that was there a moment ago: Motion can
 * leave one invisible when it comes back while others are still leaving.
 * `isStill` changes the digits in place, without any movement.
 */
export function roll(
	shown: Shown,
	value: number,
	text: string,
	isStill = false,
): Shown {
	if (text === shown.text) return shown;
	let { nextId } = shown;
	const slots = toSlots(text).map((slot): ShownSlot => {
		const old = shown.slots.find(({ key }) => key === slot.key);
		const id = old?.id ?? nextId++;
		const isKept = old && (isStill || old.text === slot.text);
		return { ...slot, id, textId: isKept ? old.textId : nextId++ };
	});
	const direction: Direction = value < shown.value ? -1 : 1;
	return { value, text, direction, slots, nextId };
}
