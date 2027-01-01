import { lockStatus } from "#shared/devices.ts";
import { defineDevice } from "./define-device.ts";

export const aqaraDoorLock = defineDevice({
	matches: ({ manufacturer, model }) =>
		manufacturer === "Aqara" && model === "Aqara Smart Lock U200",

	project: (device, find) => {
		const lock = find.byDomain("lock");
		if (!lock) return null;
		const mode = find.bySuffix("select", "mode_de_fonctionnement");
		const changedBy = lock.attributes.changed_by;
		return {
			type: "door_lock",
			id: device.id,
			name: device.name,
			roomId: device.areaId,
			lock: {
				entityId: lock.entityId,
				// Neither locked nor unlocked, unless Home Assistant says so.
				status: lockStatus.safeParse(lock.value).data ?? "unknown",
				changedBy: typeof changedBy === "string" ? changedBy : null,
			},
			isRemotelyControllable: mode?.value !== "no_remote_lock_unlock",
			battery: find.battery(),
		};
	},
});
