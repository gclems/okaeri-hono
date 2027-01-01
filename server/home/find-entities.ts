import type { Find, FoundEntity } from "./devices/define-device.ts";
import type { EntityState, HomeEntity } from "./home-state.ts";

const isUnavailable = (value: string | null | undefined) =>
	value === "unavailable" || value === "unknown";

/** Added when another entity already has the same id. */
const DUPLICATE = /_\d+$/;

const localId = (entityId: string) => entityId.slice(entityId.indexOf(".") + 1);

/** Looks among the entities of one device. */
export function findEntities(
	entities: HomeEntity[],
	stateOf: (entityId: string) => EntityState | undefined,
): Find {
	const describe = (entity: HomeEntity | undefined): FoundEntity | null => {
		if (!entity) return null;
		const state = stateOf(entity.id);
		return {
			entityId: entity.id,
			value: isUnavailable(state?.value) ? null : (state?.value ?? null),
			attributes: state?.attributes ?? {},
		};
	};

	const bySuffix = (domain: string, suffix: string) => {
		const { prefix, duplicate } = commonParts(
			entities.map(({ id }) => localId(id)),
		);
		const id = `${domain}.${prefix}${suffix}${duplicate}`;
		return prefix
			? describe(entities.find((entity) => entity.id === id))
			: null;
	};

	const byEnding = (domain: string, ending: string) => {
		const candidates = entities.filter(
			({ id }) =>
				id.startsWith(`${domain}.`) &&
				localId(id).replace(DUPLICATE, "").endsWith(`_${ending}`),
		);
		// The shortest one: "x_temperature" rather than "x_apparent_temperature".
		return describe(
			candidates.toSorted((a, b) => a.id.length - b.id.length)[0],
		);
	};

	return {
		byDomain: (domain) =>
			describe(entities.find(({ id }) => id.startsWith(`${domain}.`))),
		bySuffix,
		byEnding,
	};
}

/**
 * What Home Assistant puts around each name: the one of the device, and the same
 * `_2` everywhere when another device already has that name. Comparing whole ids
 * keeps `tension_de_batterie` from passing for `batterie`.
 */
function commonParts(localIds: string[]): {
	prefix: string;
	duplicate: string;
} {
	const [first, ...others] = localIds;
	if (first === undefined || others.length === 0) {
		return { prefix: "", duplicate: "" };
	}
	// Ends with "_", so that an entity named after its device counts as well.
	let prefix = `${first}_`;
	while (prefix && !others.every((id) => `${id}_`.startsWith(prefix))) {
		prefix = prefix.slice(0, prefix.lastIndexOf("_", prefix.length - 2) + 1);
	}
	const number = DUPLICATE.exec(first)?.[0] ?? "";
	const isShared = others.every((id) => id.endsWith(number));
	return { prefix, duplicate: isShared ? number : "" };
}
