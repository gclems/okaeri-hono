import { decodeQR } from "qr/decode.js";
import { expect, it } from "vitest";
import { createMatrix, drawQrCode } from "../../../server/unifi/qr-code.ts";
import { wifiPayload } from "../../../server/unifi/wifi-payload.ts";

const payload = (name: string, passphrase: string) =>
	wifiPayload({ name, passphrase, isHidden: false });

const SCALE = 4;
const MARGIN = 4;

/** The pixels of a code whose logo is one grey square: worse than the real one. */
function paint({ matrix, size, logoSize }: ReturnType<typeof createMatrix>) {
	const side = (size + 2 * MARGIN) * SCALE;
	const data = new Uint8Array(side * side * 4).fill(255);
	const start = (size - logoSize) / 2;
	const isLogo = (n: number) => n >= start && n < start + logoSize;
	for (let index = 0; index < side * side; index += 1) {
		const x = Math.floor((index % side) / SCALE) - MARGIN;
		const y = Math.floor(index / side / SCALE) - MARGIN;
		const color = isLogo(x) && isLogo(y) ? 128 : matrix[y]?.[x] ? 0 : 255;
		data.fill(color, index * 4, index * 4 + 3);
	}
	return { width: side, height: side, data };
}

// The same cases were read from the real page, in a browser.
it.each([
	["short", payload("Inventé", "abc12345")],
	["usual", payload("Reseau-Invente", "correct-cheval-pile")],
	["the longest", payload("x".repeat(32), "x7Kq".repeat(16).slice(0, 63))],
	["accents", payload("Île été œuvre ñ 日本", "clé-déjà-vüe-ça")],
	["escaped", payload('a\\b;c,d"e:f', '\\;,":\\;,":pw')],
	["all escaped", payload("é".repeat(16), '\\;,":'.repeat(13).slice(0, 63))],
])("is read without what the logo covers: %s", (_, text) => {
	const code = createMatrix(text);
	expect(code.matrix).toHaveLength(code.size);
	// As many modules on each side of the logo.
	expect((code.size - code.logoSize) % 2).toBe(0);
	expect(decodeQR(paint(code), { timeLimit: 2_000 })).toBe(text);
});

it("draws an image that stands alone, and does not say the text", () => {
	const svg = drawQrCode(payload("Inventé", "abc12345"));
	expect(svg).not.toMatch(/Invent|abc12345|WIFI/);
	expect(svg).not.toMatch(
		/<script|<style|http(?!:\/\/www\.w3\.org\/2000\/svg)/,
	);
	expect(svg).toContain('href="data:image/png;base64,iVBOR');
});
