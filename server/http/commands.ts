import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";
import {
	api,
	type CommandError,
	type CommandFailure,
	type RoomFailure,
} from "#shared/api.ts";
import {
	type Command,
	changeBulbColor,
	lockDoor,
	type RoomLightsCommand,
	switchBulb,
	switchOffAllLights,
	switchRoomLights,
} from "../home/commands.ts";
import type { HomeState } from "../home/home-state.ts";

export type CommandOptions = {
	home: Pick<HomeState, "isConnected" | "snapshot">;
	send: (command: Command) => Promise<"accepted" | CommandFailure>;
};

const statuses: Record<CommandFailure, ContentfulStatusCode> = {
	forbidden: 403,
	invalid: 422,
	refused: 502,
	disconnected: 503,
	busy: 504,
	unconfirmed: 504,
};

const MAX_BODY_BYTES = 1024;

const fail = (c: Context, error: CommandFailure, rooms?: RoomFailure[]) =>
	c.json<CommandError>({ error, ...(rooms && { rooms }) }, statuses[error]);

/**
 * The page and the API share one address. Only the host is compared: behind
 * Tailscale, the browser says `https` while this server receives plain HTTP.
 */
function isSameHost(origin: string, c: Context): boolean {
	try {
		return new URL(origin).host === c.req.header("host");
	} catch {
		return false;
	}
}

/**
 * Commands of the screens. None opens a door: there is no route, field nor value
 * for it (F9). Every one wants JSON, even if empty: a browser never sends that
 * to another site without asking first, and `csrf` ignores it (C1).
 */
export function createCommandRoutes({ home, send }: CommandOptions): Hono {
	const app = new Hono();

	app.use("/api/*", async (c, next) => {
		try {
			return await csrf({ origin: isSameHost })(c, next);
		} catch (error) {
			if (error instanceof HTTPException) return fail(c, "forbidden");
			throw error;
		}
	});

	const limit = bodyLimit({
		maxSize: MAX_BODY_BYTES,
		onError: (c) => fail(c, "invalid"),
	});

	/** Validates, then checks the connection, then lets the home decide (C3). */
	function route<Body>(
		{ path, body }: { path: string; body: z.ZodType<Body> },
		decide: (c: Context, body: Body) => Command | null,
	): void {
		app.post(path, limit, async (c) => {
			const request = await readBody(c, body);
			if (!request) return fail(c, "invalid");
			if (!home.isConnected()) return fail(c, "disconnected");
			const command = decide(c, request);
			if (!command) return fail(c, "invalid");
			const outcome = await send(command);
			return outcome === "accepted" ? c.body(null, 202) : fail(c, outcome);
		});
	}

	const id = (c: Context) => c.req.param("id") ?? "";

	route(api.setRoomLights, (c, { state }) =>
		switchRoomLights(home.snapshot(), id(c), state),
	);
	route(api.setBulb, (c, { state }) =>
		switchBulb(home.snapshot(), id(c), state),
	);
	route(api.setBulbColor, (c, change) =>
		changeBulbColor(home.snapshot(), id(c), change),
	);
	route(api.lockDoor, (c) => lockDoor(home.snapshot(), id(c)));

	app.post(api.turnOffAllLights.path, limit, async (c) => {
		if (!(await readBody(c, api.turnOffAllLights.body))) {
			return fail(c, "invalid");
		}
		if (!home.isConnected()) return fail(c, "disconnected");
		const commands = switchOffAllLights(home.snapshot());
		if (commands.length === 0) return fail(c, "invalid");
		const failures = await sendToRooms(commands, send);
		const error = summarize(failures, commands.length);
		return error ? fail(c, error, failures) : c.body(null, 202);
	});

	return app;
}

async function readBody<Body>(
	c: Context,
	schema: z.ZodType<Body>,
): Promise<Body | null> {
	const type = c.req.header("content-type") ?? "";
	if (!/^application\/json\s*(;|$)/i.test(type)) return null;
	const content: unknown = await c.req.json().catch(() => null);
	return schema.safeParse(content).data ?? null;
}

async function sendToRooms(
	commands: RoomLightsCommand[],
	send: CommandOptions["send"],
): Promise<RoomFailure[]> {
	const outcomes = await Promise.all(
		commands.map(async (command) => ({
			roomId: command.roomId,
			error: await send(command),
		})),
	);
	return outcomes.filter(
		(room): room is RoomFailure => room.error !== "accepted",
	);
}

/**
 * One code for several rooms. A code speaks for the whole house only if every
 * room got it; otherwise the whole is not confirmed, and the rooms tell why.
 */
function summarize(
	failures: RoomFailure[],
	roomCount: number,
): CommandFailure | null {
	const [first] = failures;
	if (!first) return null;
	const isShared =
		failures.length === roomCount &&
		failures.every(({ error }) => error === first.error);
	return isShared ? first.error : "unconfirmed";
}
