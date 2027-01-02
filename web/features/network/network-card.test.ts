import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { api } from "#shared/api.ts";
import { useHomeStore } from "../../live/home-store.ts";
import { NetworkCard } from "./network-card.tsx";
import { WifiQrCode } from "./wifi-qr-code.tsx";

it("does not ask for the QR code while its view is hidden", () => {
	// A static render reads the initial state.
	useHomeStore.getInitialState().network = {
		isConfigured: true,
		rate: null,
		receivedAt: 0,
	};
	const card = renderToStaticMarkup(createElement(NetworkCard));
	expect(card).toMatch(
		/aria-label="QR code du Wi-Fi"[^>]*aria-pressed="false"/,
	);
	expect(card).not.toContain(api.wifiQrCode.path);
	// What the view would ask for once shown.
	expect(
		renderToStaticMarkup(createElement(WifiQrCode, { onRetry: () => {} })),
	).toContain(api.wifiQrCode.path);
});
