import type { Network } from "../../../server/unifi/network.ts";
import type { WifiQrCode } from "../../../server/unifi/wifi-qr-code.ts";

/** For tests that have nothing to say about the network. */
export const noNetwork: Pick<Network, "state" | "subscribe"> = {
	state: () => ({ isConfigured: false, rate: null }),
	subscribe: () => () => {},
};

export const noWifiQrCode: WifiQrCode = {
	read: async () => ({ error: "unavailable" }),
};
