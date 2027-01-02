/**
 * A carousel that loops holds a copy of its last slide before the first one, and
 * a copy of the first one after the last. Positions count these places from the
 * left: 0 is a copy, slides go from 1 to `count`, and `count + 1` is a copy.
 * Moving by `count` places near an edge shows the same picture.
 */

/** Index of the slide nearest to a position, which can be between two places. */
export function slideAt(position: number, count: number): number {
	return (Math.round(position) - 1 + count) % count;
}

/** Position of a slide itself, never of its copy. */
export const placeOf = (slide: number) => slide + 1;

/**
 * Where slides at rest belong: on the one that was asked for, even if the way to
 * it was cut, or else on the nearest. `jump` is null when they are there already.
 */
export function settle(
	position: number,
	goal: number | null,
	count: number,
): { slide: number; jump: number | null } {
	const slide = goal ?? slideAt(position, count);
	const place = placeOf(slide);
	// Browsers round to a fraction of a pixel.
	const isThere = Math.abs(position - place) < 0.005;
	return { slide, jump: isThere ? null : place };
}

/**
 * The shortest way to a slide, forward when both are as long. `from` differs
 * from the current position when a jump to the same picture avoids going back
 * through every slide.
 */
export function planScroll(
	position: number,
	slide: number,
	count: number,
): { from: number; to: number } {
	const samePictures = (place: number) =>
		[place, place - count, place + count].filter(
			(other) => other >= 0 && other <= count + 1,
		);
	let best = { from: position, to: placeOf(slide) };
	for (const from of samePictures(position)) {
		for (const to of samePictures(placeOf(slide))) {
			const gain = Math.abs(best.to - best.from) - Math.abs(to - from);
			const isForwardInstead = gain === 0 && best.to < best.from && to > from;
			if (gain > 0 || isForwardInstead) best = { from, to };
		}
	}
	return best;
}
