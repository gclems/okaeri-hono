import type { Network } from "../../../server/unifi/network.ts";

/** For tests that have nothing to say about the network. */
export const noNetwork: Pick<Network, "state" | "subscribe"> = {
	state: () => ({ isConfigured: false, rate: null }),
	subscribe: () => () => {},
};
