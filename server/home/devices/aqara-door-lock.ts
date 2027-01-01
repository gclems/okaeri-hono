import { lockStatus } from "#shared/devices.ts";
import { defineDevice } from "./define-device.ts";
import { battery, binarySensor, byDomain, only, select } from "./readers.ts";

export const aqaraDoorLock = defineDevice({
	matches: ({ manufacturer, model }) =>
		manufacturer === "Aqara" && model === "Aqara Smart Lock U200",

	entities: {
		lock: byDomain("lock", only("changed_by")),
		mode: select("mode_de_fonctionnement"),
		battery: battery(),
		// Only for the journal.
		actuator: binarySensor("actionneur"),
		lowBattery: binarySensor("batterie"),
	},

	project: (device, { lock, mode, battery }) => {
		if (!lock) return null;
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
			isRemotelyControllable: mode !== "no_remote_lock_unlock",
			battery,
		};
	},

	journal: ["lock", "mode", "battery", "actuator", "lowBattery"],
});
