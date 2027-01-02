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

export type Shown = { value: number; text: string; direction: Direction };

/** What to show next. The same object when nothing has to move. */
export function roll(shown: Shown, value: number, text: string): Shown {
	if (text === shown.text) return shown;
	return { value, text, direction: value < shown.value ? -1 : 1 };
}
