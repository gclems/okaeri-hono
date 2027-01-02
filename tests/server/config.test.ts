import { describe, expect, it } from "vitest";
import { readConfig } from "../../server/config.ts";

const required = {
	HOME_ASSISTANT_URL: "homeassistant.local:8123",
	HOME_ASSISTANT_TOKEN: "secret-token",
};

it("uses defaults for local development", () => {
	expect(readConfig(required)).toEqual({
		homeAssistant: {
			url: "wss://homeassistant.local:8123/api/websocket",
			token: "secret-token",
		},
		port: 3000,
		databasePath: "data/okaeri.sqlite",
		allowedHosts: [],
		version: "dev",
		metNorway: {
			url: "https://api.met.no/weatherapi/sunrise/3.0/sun",
			userAgent: "Okaeri/dev",
			place: { latitude: 48.8566, longitude: 2.3522 },
		},
		unifi: null,
		unifiProblem: null,
	});
});

it("names every invalid variable at once", () => {
	const read = () => readConfig({ PORT: "door", DATABASE_PATH: "" });
	expect(read).toThrow(/PORT/);
	expect(read).toThrow(/DATABASE_PATH/);
	expect(read).toThrow(/HOME_ASSISTANT_URL/);
	expect(read).toThrow(/HOME_ASSISTANT_TOKEN/);
});

it("reads the names that screens may use", () => {
	const read = (OKAERI_ALLOWED_HOSTS: string) =>
		readConfig({ ...required, OKAERI_ALLOWED_HOSTS }).allowedHosts;
	expect(read("")).toEqual([]);
	expect(read(" Okaeri.Example.org., home.example.org,")).toEqual([
		"okaeri.example.org",
		"home.example.org",
	]);
	for (const list of [
		"https://a.example",
		"a.example:80",
		"*.example",
		"a b",
	]) {
		expect(() => read(list)).toThrow(/OKAERI_ALLOWED_HOSTS/);
	}
});

it.each(["192.168.1.10", "home.example.org", "[::1]:8123"])(
	"accepts the host %s",
	(address) => {
		const config = readConfig({
			...required,
			HOME_ASSISTANT_URL: address,
			HOME_ASSISTANT_SCHEME: "ws",
		});
		expect(config.homeAssistant.url).toBe(`ws://${address}/api/websocket`);
	},
);

it.each([
	"wss://homeassistant.local",
	"http://homeassistant.local:8123",
	"homeassistant.local/api",
	"user:secret-token@homeassistant.local",
])("rejects the address %s without repeating it", (address) => {
	const read = () => readConfig({ ...required, HOME_ASSISTANT_URL: address });
	expect(read).toThrow(/without ws:\/\/ or path/);
	expect(read).not.toThrow(address);
});

it("never repeats the token", () => {
	const swapped = {
		HOME_ASSISTANT_URL: "secret-token!",
		HOME_ASSISTANT_SCHEME: "secret-token",
		HOME_ASSISTANT_TOKEN: " ",
	};
	expect(() => readConfig(swapped)).toThrow(/HOME_ASSISTANT_SCHEME/);
	expect(() => readConfig(swapped)).not.toThrow(/secret-token/);
});

it("reads where the home is, and how to present itself to MET Norway", () => {
	const read = (variables: Record<string, string>) =>
		readConfig({ ...required, ...variables }).metNorway;
	expect(
		read({
			LATITUDE: "-12.5",
			LONGITUDE: "0",
			MET_NO_USER_AGENT: "Okaeri/1.0 https://example.org",
		}),
	).toMatchObject({
		place: { latitude: -12.5, longitude: 0 },
		userAgent: "Okaeri/1.0 https://example.org",
	});
	// Docker Compose gives an empty text for what is not set.
	expect(read({ LATITUDE: "", LONGITUDE: " ", MET_NO_USER_AGENT: "" })).toEqual(
		readConfig(required).metNorway,
	);
	expect(
		readConfig({ ...required, OKAERI_VERSION: "1a2b" }).metNorway.userAgent,
	).toBe("Okaeri/1a2b");
});

it("rejects a wrong place without repeating it", () => {
	const read = () =>
		readConfig({ ...required, LATITUDE: "91.234", LONGITUDE: "2,35" });
	expect(read).toThrow(/LATITUDE/);
	expect(read).toThrow(/LONGITUDE/);
	expect(read).not.toThrow(/91\.234|2,35/);
	expect(() =>
		readConfig({ ...required, MET_NO_USER_AGENT: "Okaeri é" }),
	).toThrow(/MET_NO_USER_AGENT/);
});

describe("the UniFi console", () => {
	const read = (UNIFY_URL?: string, UNIFY_API_KEY?: string) => {
		const { unifi, unifiProblem } = readConfig({
			...required,
			UNIFY_URL,
			UNIFY_API_KEY,
		});
		return { unifi, unifiProblem };
	};

	it("is optional, and an empty value counts as absent", () => {
		const absent = { unifi: null, unifiProblem: null };
		expect(read()).toEqual(absent);
		expect(read("", " ")).toEqual(absent);
	});

	it.each([
		["https://192.0.2.1", "https://192.0.2.1"],
		["http://192.0.2.1:8080/", "http://192.0.2.1:8080"],
		[" https://unifi.example.org:8443/ ", "https://unifi.example.org:8443"],
		["https://[2001:db8::1]", "https://[2001:db8::1]"],
	])("is found at %s", (address, url) => {
		expect(read(address, "secret-key")).toEqual({
			unifi: { url, apiKey: "secret-key" },
			unifiProblem: null,
		});
	});

	it.each([
		["private.example", "secret-key", "UNIFY_URL: expected"],
		["private.example:443", "secret-key", "UNIFY_URL: expected"],
		["ftp://private.example", "secret-key", "UNIFY_URL: expected"],
		["https://u:secret@private.example", "key", "UNIFY_URL: expected"],
		["https://private.example?key=1", "secret-key", "UNIFY_URL: expected"],
		["https://private.example:99999", "secret-key", "UNIFY_URL: expected"],
		["https://private.example", "clé-secret", "UNIFY_API_KEY: expected"],
		["https://private.example", "", "without UNIFY_API_KEY"],
		["", "secret-key", "without UNIFY_URL"],
	])("is left out with %s and %s, without repeating them", (url, key, text) => {
		const { unifi, unifiProblem } = read(url, key);
		expect(unifi).toBeNull();
		expect(unifiProblem).toContain(text);
		expect(unifiProblem).not.toMatch(/private|secret/);
	});
});
