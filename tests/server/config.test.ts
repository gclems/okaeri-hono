import { expect, it } from "vitest";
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
