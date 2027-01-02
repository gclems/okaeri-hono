import { readFileSync } from "node:fs";
import { encodeQR } from "qr";

/** What readers need around the code, in modules. */
const QUIET_ZONE = 4;
/** Side of a finder pattern, in modules. */
const FINDER = 7;
/**
 * Part of the side left to the logo. The code can lose up to 30% of itself, but
 * readers miss long ones from about 0.22. The Laravel version always clears 13
 * modules, which is a third of a short code.
 */
const LOGO_RATIO = 0.19;

const logo = readFileSync(
	new URL("qr-code-logo.png", import.meta.url),
	"base64",
);

/** The code without what the logo covers. True is a dark module. */
export function createMatrix(text: string) {
	// The library always adds a border, here of one module.
	const matrix = encodeQR(text, "raw", { ecc: "high", border: 1 })
		.slice(1, -1)
		.map((row) => row.slice(1, -1));
	const size = matrix.length;
	// Odd as the side of every code, to be exactly in the middle.
	const logoSize = 2 * Math.floor((size * LOGO_RATIO) / 2) + 1;
	const start = (size - logoSize) / 2;
	const isLogo = (position: number) =>
		position >= start && position < start + logoSize;
	return {
		size,
		logoSize,
		matrix: matrix.map((row, y) =>
			row.map((isDark, x) => isDark && !(isLogo(x) && isLogo(y))),
		),
	};
}

/**
 * Draws a text as a QR code, in SVG: round modules, and the logo in the middle.
 * Always dark on white, which every reader knows, whatever the theme.
 */
export function drawQrCode(text: string): string {
	const { matrix, size, logoSize } = createMatrix(text);
	const isFinder = (x: number, y: number) =>
		(x < FINDER || x >= size - FINDER) &&
		(y < FINDER || y >= size - FINDER) &&
		!(x >= size - FINDER && y >= size - FINDER);

	// A line without length and with round ends is a disc, in few characters.
	let discs = "";
	matrix.forEach((row, y) => {
		row.forEach((isDark, x) => {
			if (isDark && !isFinder(x, y)) discs += `M${x + 0.5} ${y + 0.5}h0`;
		});
	});
	const finders = [
		[0, 0],
		[size - FINDER, 0],
		[0, size - FINDER],
	]
		.map(
			([x = 0, y = 0]) =>
				`M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`,
		)
		.join("");
	const side = size + 2 * QUIET_ZONE;
	const logoStart = (size - logoSize) / 2;
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-QUIET_ZONE} ${-QUIET_ZONE} ${side} ${side}">`,
		`<path fill="#fff" d="M${-QUIET_ZONE} ${-QUIET_ZONE}h${side}v${side}h${-side}z"/>`,
		`<path fill="none" stroke="#000" stroke-linecap="round" d="${discs}"/>`,
		`<path d="${finders}"/>`,
		`<image x="${logoStart}" y="${logoStart}" width="${logoSize}" height="${logoSize}" href="data:image/png;base64,${logo}"/>`,
		"</svg>",
	].join("");
}
