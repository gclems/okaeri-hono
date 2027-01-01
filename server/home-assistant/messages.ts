import { z } from "zod";
import type {
	EntityState,
	HomeDevice,
	RegisteredEntity,
	Room,
} from "../home/home-state.ts";

const id = z.string().min(1);
const optionalId = id.nullish().transform((value) => value ?? null);
// Some integrations register a number where a text is expected.
const optionalText = z
	.union([z.string(), z.number()])
	.nullish()
	.transform((value) => (value == null ? null : String(value)));

const area = z
	.object({
		area_id: id,
		name: z.string(),
		temperature_entity_id: optionalId,
		humidity_entity_id: optionalId,
	})
	.transform(
		(item): Room => ({
			id: item.area_id,
			name: item.name,
			temperatureEntityId: item.temperature_entity_id,
			humidityEntityId: item.humidity_entity_id,
		}),
	);

const device = z
	.object({
		id,
		area_id: optionalId,
		name_by_user: optionalText,
		name: optionalText,
		manufacturer: optionalText,
		model: optionalText,
		disabled_by: optionalText,
		entry_type: optionalText,
	})
	.transform(
		(item): HomeDevice => ({
			id: item.id,
			name: item.name_by_user ?? item.name ?? "unknown",
			areaId: item.area_id,
			manufacturer: item.manufacturer,
			model: item.model,
			isDisabled: item.disabled_by !== null,
			isVirtual: item.entry_type === "service",
		}),
	);

const entity = z
	.object({
		entity_id: id,
		device_id: optionalId,
		name: optionalText,
		original_name: optionalText,
		platform: optionalText,
		disabled_by: optionalText,
	})
	.transform(
		(item): RegisteredEntity => ({
			id: item.entity_id,
			name: item.name ?? item.original_name ?? item.entity_id,
			deviceId: item.device_id,
			platform: item.platform,
			isDisabled: item.disabled_by !== null,
		}),
	);

const state = z
	.object({
		entity_id: id,
		state: z.string().nullish(),
		attributes: z.record(z.string(), z.unknown()).nullish(),
	})
	.transform(
		(item): EntityState => ({
			entityId: item.entity_id,
			value: item.state ?? null,
			attributes: item.attributes ?? {},
		}),
	);

const stateChange = z
	.object({
		data: z.object({ entity_id: id, new_state: state.nullable() }),
	})
	.transform(({ data }) => ({
		entityId: data.entity_id,
		state: data.new_state,
	}));

export type List<Item> = {
	name: string;
	command: string;
	item: z.ZodType<Item>;
};

const list = <Item>(
	name: string,
	command: string,
	item: z.ZodType<Item>,
): List<Item> => ({ name, command, item });

/** The only commands Okaeri sends to read the home, and how to read answers. */
export const lists = {
	rooms: list("rooms", "config/area_registry/list", area),
	devices: list("devices", "config/device_registry/list", device),
	entities: list("entities", "config/entity_registry/list", entity),
	states: list("states", "get_states", state),
};

export type ParsedList<Item> = {
	items: Item[];
	/** Why each unreadable item was left out. */
	rejected: string[];
};

/** Reads a list item by item, so that a malformed one does not hide the rest. */
export function parseList<Item>(
	schema: z.ZodType<Item>,
	answer: unknown,
): ParsedList<Item> {
	if (!Array.isArray(answer)) {
		throw new Error("Home Assistant did not answer with a list");
	}
	const items: Item[] = [];
	const rejected: string[] = [];
	for (const [index, value] of answer.entries()) {
		const result = schema.safeParse(value);
		if (result.success) items.push(result.data);
		else rejected.push(`Item ${index}: ${z.prettifyError(result.error)}`);
	}
	return { items, rejected };
}

/** Reads a `state_changed` event. A null state means the entity is gone. */
export function parseStateChange(event: unknown) {
	return stateChange.safeParse(event);
}
