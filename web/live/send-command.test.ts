import { expect, it, vi } from "vitest";
import type { CommandFailure } from "#shared/api.ts";
import { describeFailure, sendCommand } from "./send-command.ts";

const answering = (status: number, body: BodyInit | null = null) =>
	vi.fn<typeof fetch>(async () => new Response(body, { status }));

it("sends JSON to the address of the room, once", async () => {
	const request = answering(202);
	expect(
		await sendCommand(
			"setRoomLights",
			"salle à/manger",
			{ state: "on" },
			request,
		),
	).toBeNull();
	expect(request).toHaveBeenCalledOnce();
	const [url, options] = request.mock.calls[0] ?? [];
	expect(url).toBe("/api/rooms/salle%20%C3%A0%2Fmanger/lights");
	expect(options).toMatchObject({
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: '{"state":"on"}',
	});
});

it("sends a body even when there is nothing to say", async () => {
	const request = answering(202);
	await sendCommand("lockDoor", "door", {}, request);
	expect(request.mock.calls[0]?.[0]).toBe("/api/doors/door/lock");
	expect(request.mock.calls[0]?.[1]?.body).toBe("{}");
});

it.each([
	[403, "forbidden", "autre adresse"],
	[422, "invalid", "n’accepte pas"],
	[502, "refused", "a refusé"],
	[503, "disconnected", "rien n’a été envoyé"],
	[504, "busy", "rien n’a été envoyé"],
	[504, "unconfirmed", "non confirmée"],
] as [number, CommandFailure, string][])(
	"C3: understands %s %s",
	async (status, error, message) => {
		const request = answering(status, JSON.stringify({ error }));
		const failure = await sendCommand("lockDoor", "door", {}, request);
		expect(failure).toEqual({ error });
		expect(describeFailure(error)).toContain(message);
		// A command without an answer may have worked.
		expect(describeFailure(error)).not.toMatch(/échou|échec/i);
	},
);

it("keeps the rooms that are not known to be off", async () => {
	const answer = {
		error: "unconfirmed",
		rooms: [{ roomId: "salon", error: "refused" }],
	};
	const request = answering(504, JSON.stringify(answer));
	expect(await sendCommand("turnOffAllLights", null, {}, request)).toEqual(
		answer,
	);
});

it.each([
	["the page of a proxy", answering(502, "<html>")],
	["an error of the server", answering(500, '{"error":"internal_error"}')],
	["another success", answering(200, "{}")],
	["a lost network", vi.fn<typeof fetch>().mockRejectedValue(new TypeError())],
])("C3: takes %s for an unconfirmed command", async (_, request) => {
	expect(await sendCommand("lockDoor", "door", {}, request)).toEqual({
		error: "unconfirmed",
	});
	expect(request).toHaveBeenCalledOnce();
});
