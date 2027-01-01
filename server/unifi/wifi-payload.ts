export type WifiAccess = {
	name: string;
	/** Null for an open network. */
	passphrase: string | null;
	isHidden: boolean;
};

const escapeText = (text: string) => text.replace(/[\\;,":]/g, "\\$&");

/** What a QR code holds for a phone to join the network. */
export function wifiPayload({
	name,
	passphrase,
	isHidden,
}: WifiAccess): string {
	const security =
		passphrase === null
			? `T:nopass;S:${escapeText(name)};`
			: `T:WPA;S:${escapeText(name)};P:${escapeText(passphrase)};`;
	return `WIFI:${security}H:${isHidden};;`;
}
