import { expect, it } from "vitest";
import { wifiPayload } from "../../../server/unifi/wifi-payload.ts";

it("describes a network as phones expect it", () => {
	expect(
		wifiPayload({ name: "Maison", passphrase: "abc 123", isHidden: false }),
	).toBe("WIFI:T:WPA;S:Maison;P:abc 123;H:false;;");
	expect(
		wifiPayload({ name: "Maison", passphrase: "abc", isHidden: true }),
	).toBe("WIFI:T:WPA;S:Maison;P:abc;H:true;;");
});

it("escapes what has a meaning in this text, and nothing else", () => {
	expect(
		wifiPayload({
			name: String.raw`a\b;c,d"e:f`,
			passphrase: String.raw`\;é$&'`,
			isHidden: false,
		}),
	).toBe(String.raw`WIFI:T:WPA;S:a\\b\;c\,d\"e\:f;P:\\\;é$&';H:false;;`);
});

it("describes an open network without a passphrase", () => {
	expect(
		wifiPayload({ name: "Invités", passphrase: null, isHidden: false }),
	).toBe("WIFI:T:nopass;S:Invités;H:false;;");
});
