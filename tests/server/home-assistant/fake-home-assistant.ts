import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";

export const TOKEN = "a-long-lived-token";

/** A service called by the client, as it was received. */
export type ServiceCall = {
	domain: string;
	service: string;
	service_data?: Record<string, unknown>;
	target?: Record<string, unknown>;
	return_response?: boolean;
};

/** A read, which Home Assistant offers as a service. */
export type ForecastRead = { entityId: string; kind: "hourly" | "daily" };

type Message = { id: number; type: string; event_type?: string };
type Client = {
	socket: Duplex;
	send: (...messages: unknown[]) => void;
	subscriptions: Map<string, number>;
};

const commands = {
	"config/area_registry/list": "areas",
	"config/device_registry/list": "devices",
	"config/entity_registry/list": "entities",
	get_states: "states",
} as const;

/** What the fake answers, in the shape Home Assistant uses. */
export function createHome() {
	return {
		areas: [
			{ area_id: "salon", name: "Salon", temperature_entity_id: "sensor.t" },
			{ area_id: "bureau", name: "Bureau" },
		] as unknown[],
		devices: [
			{ id: "d1", name: "Lampe", name_by_user: "Ma lampe", area_id: "salon" },
			{ id: "d2", name: "Coupé", disabled_by: "user" },
			{ id: "d3", entry_type: "service", manufacturer: "Météo" },
		] as unknown[],
		entities: [
			{ entity_id: "light.lampe", device_id: "d1", original_name: "Lampe" },
			{ entity_id: "sensor.t", device_id: "d1", name: "Température" },
			{ entity_id: "sensor.blank", device_id: "d1", name: "  " },
			{ entity_id: "sensor.off", device_id: "d1", disabled_by: "user" },
			{ entity_id: "sun.sun", device_id: null },
		] as unknown[],
		states: [
			state("light.lampe", "on", { brightness: 100 }),
			state("sensor.t", "19.5"),
			state("sun.sun", "above_horizon"),
			state("input_boolean.vacances", "off"),
		] as unknown[],
	};
}

export function state(entityId: string, value: unknown, attributes = {}) {
	return { entity_id: entityId, state: value, attributes };
}

/** Server to client frames are never masked. */
function encode(opcode: number, payload: Buffer): Buffer {
	const header =
		payload.length < 126
			? Buffer.from([0x80 | opcode, payload.length])
			: Buffer.from([0x80 | opcode, 127, ...Array(8).fill(0)]);
	if (payload.length >= 126) {
		header.writeBigUInt64BE(BigInt(payload.length), 2);
	}
	return Buffer.concat([header, payload]);
}

/** Reads the complete frames of a buffer, and returns what is left. */
function decode(
	buffer: Buffer,
	onFrame: (opcode: number, payload: Buffer) => void,
): Buffer {
	let rest = buffer;
	while (rest.length >= 6) {
		const short = (rest[1] ?? 0) & 0x7f;
		const start = short === 126 ? 8 : 6;
		if (rest.length < start) break;
		const length = short === 126 ? rest.readUInt16BE(2) : short;
		if (rest.length < start + length) break;
		const mask = rest.subarray(start - 4, start);
		const payload = Buffer.from(rest.subarray(start, start + length));
		for (let index = 0; index < length; index += 1) {
			payload[index] = (payload[index] ?? 0) ^ (mask[index % 4] ?? 0);
		}
		onFrame((rest[0] ?? 0) & 0x0f, payload);
		rest = rest.subarray(start + length);
	}
	return rest;
}

export class FakeHomeAssistant {
	home = createHome();
	/** Set to another value to refuse the client. */
	token = TOKEN;
	/** When true, sockets stay open and nothing is ever answered. */
	isSilent = false;
	/** Called before each list is answered. Return false to answer yourself. */
	onCommand: (type: string, answer: (result: unknown) => void) => boolean =
		() => true;
	/** Services called since the beginning, in order. */
	serviceCalls: ServiceCall[] = [];
	/** Called at each service call: accepts it, refuses it, or stays silent. */
	onService: (
		call: ServiceCall,
		accept: () => void,
		refuse: (code: string, message: string) => void,
	) => void = (_, accept) => accept();
	/** Forecasts of every weather entity, in the shape Home Assistant uses. */
	forecasts: Record<ForecastRead["kind"], unknown> = { hourly: [], daily: [] };
	/** Forecasts asked for since the beginning. They are not commands. */
	forecastReads: ForecastRead[] = [];
	/** Called at each of them. Return false to answer yourself. */
	onForecasts: (
		read: ForecastRead,
		answer: (forecast: unknown) => void,
	) => boolean = () => true;
	/** Every message received since the beginning. */
	received: string[] = [];
	connections = 0;
	/** Connections that the client dropped, along with what was on its way. */
	resets = 0;
	port = 0;
	#server: Server | null = null;
	#clients = new Set<Client>();

	get address(): string {
		return `127.0.0.1:${this.port}`;
	}

	get url(): string {
		return `ws://${this.address}/api/websocket`;
	}

	/** Listens again on the same port after a stop. */
	async start(): Promise<void> {
		const server = createServer();
		server.on("upgrade", (request, socket) => {
			const key = request.headers["sec-websocket-key"];
			const accept = createHash("sha1")
				.update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
				.digest("base64");
			socket.write(
				`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
			);
			this.#accept(socket);
		});
		server.listen(this.port, "127.0.0.1");
		await once(server, "listening");
		this.port = (server.address() as AddressInfo).port;
		this.#server = server;
	}

	async stop(): Promise<void> {
		const server = this.#server;
		if (!server) return;
		this.#server = null;
		for (const { socket } of this.#clients) socket.destroy();
		server.close();
		await once(server, "close");
	}

	/** Sends events in one network packet, as a busy Home Assistant does. */
	emit(...events: [type: string, data?: object][]): void {
		for (const { send, subscriptions } of this.#clients) {
			send(...events.map((event) => toMessage(subscriptions, event)));
		}
	}

	/** Changes a state, then tells about it. */
	change(entityId: string, value: unknown, attributes = {}): void {
		const next = state(entityId, value, attributes);
		this.home.states = [
			...this.home.states.filter(
				(item) => (item as { entity_id?: string }).entity_id !== entityId,
			),
			next,
		];
		this.emit(["state_changed", { entity_id: entityId, new_state: next }]);
	}

	/** Stops reading, without closing, as if the network were cut. */
	freeze(): void {
		for (const { socket } of this.#clients) socket.pause();
	}

	thaw(): void {
		for (const { socket } of this.#clients) socket.resume();
	}

	sendRaw(text: string): void {
		for (const { socket } of this.#clients) {
			socket.write(encode(1, Buffer.from(text)));
		}
	}

	#accept(socket: Duplex): void {
		this.connections += 1;
		const client: Client = {
			socket,
			subscriptions: new Map(),
			send: (...messages) => {
				if (this.isSilent || socket.destroyed) return;
				socket.write(
					Buffer.concat(
						messages.map((message) =>
							encode(1, Buffer.from(JSON.stringify(message))),
						),
					),
				);
			},
		};
		this.#clients.add(client);
		socket.on("error", (error: NodeJS.ErrnoException) => {
			if (error.code === "ECONNRESET") this.resets += 1;
		});
		socket.on("close", () => this.#clients.delete(client));
		let buffer: Buffer = Buffer.alloc(0);
		socket.on("data", (chunk) => {
			buffer = decode(Buffer.concat([buffer, chunk]), (opcode, payload) => {
				if (opcode === 1) this.#answer(client, JSON.parse(payload.toString()));
				if (opcode === 8 && !this.isSilent) socket.end(encode(8, payload));
			});
		});
		client.send({ type: "auth_required", ha_version: "2026.12.0" });
	}

	#answer(client: Client, message: Message & { access_token?: string }): void {
		const { id, type } = message;
		this.received.push(type);
		if (type === "auth") {
			const isAccepted = message.access_token === this.token;
			client.send({ type: isAccepted ? "auth_ok" : "auth_invalid" });
			return;
		}
		if (type === "ping") {
			client.send({ id, type: "pong" });
			return;
		}
		const answer = (result: unknown) =>
			client.send({ id, type: "result", success: true, result });
		if (type === "subscribe_events") {
			client.subscriptions.set(message.event_type ?? "", id);
			answer(null);
			return;
		}
		if (type === "call_service") {
			const { domain, service, service_data, target, return_response } =
				message as unknown as ServiceCall;
			if (service === "get_forecasts" && return_response) {
				const entityId = String(target?.entity_id);
				const kind = service_data?.type as ForecastRead["kind"];
				const give = (forecast: unknown) =>
					answer({
						context: { id: "01J" },
						response: { [entityId]: { forecast } },
					});
				this.forecastReads.push({ entityId, kind });
				if (this.onForecasts({ entityId, kind }, give)) {
					give(this.forecasts[kind]);
				}
				return;
			}
			const call = { domain, service, service_data, target };
			this.serviceCalls.push(JSON.parse(JSON.stringify(call)));
			this.onService(
				call,
				() => answer({ context: { id: "01J" }, response: null }),
				(code, text) =>
					client.send({
						id,
						type: "result",
						success: false,
						error: { code, message: text },
					}),
			);
			return;
		}
		const list = commands[type as keyof typeof commands];
		if (!list) {
			client.send({
				id,
				type: "result",
				success: false,
				error: { code: "unknown_command", message: `Unexpected ${type}` },
			});
			return;
		}
		if (this.onCommand(type, answer)) answer(this.home[list]);
	}
}

function toMessage(
	subscriptions: Map<string, number>,
	[type, data = {}]: [type: string, data?: object],
) {
	return {
		id: subscriptions.get(type),
		type: "event",
		event: { event_type: type, data },
	};
}
