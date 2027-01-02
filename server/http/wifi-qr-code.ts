import type { Context } from "hono";
import type { WifiQrCodeError } from "#shared/api.ts";
import type { WifiQrCode } from "../unifi/wifi-qr-code.ts";

export type WifiQrCodeOptions = Pick<WifiQrCode, "read">;

const statuses = { refused: 502, unavailable: 503, timeout: 504 } as const;

const headers = {
	// The image holds the passphrase: nobody keeps it, and only our page shows it.
	"Cache-Control": "no-store",
	"Cross-Origin-Resource-Policy": "same-origin",
	"X-Content-Type-Options": "nosniff",
	// Opened on its own, an SVG is a page: this one runs nothing. It only holds
	// its logo.
	"Content-Security-Policy":
		"default-src 'none'; img-src data:; frame-ancestors 'none'; sandbox",
};

/** Gives the access to the Wi-Fi as an image, never as text. */
export function createWifiQrCodeHandler({ read }: WifiQrCodeOptions) {
	return async (c: Context): Promise<Response> => {
		for (const [name, value] of Object.entries(headers)) c.header(name, value);
		// Nobody would see the image of a HEAD request.
		if (c.req.raw.method === "HEAD") return c.body(null);
		const result = await read();
		if ("error" in result) {
			return c.json<WifiQrCodeError>(result, statuses[result.error]);
		}
		return c.body(result.svg, 200, { "Content-Type": "image/svg+xml" });
	};
}
