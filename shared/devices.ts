import { z } from "zod";

/** Every id is the one Home Assistant uses (F3). */
const id = z.string().min(1);

export const room = z.object({ id, name: z.string() });

// Below, every null means "not known", and is displayed as "–" (C8).

const common = { id, name: z.string(), roomId: id.nullable() };
/** From 0 to 100. */
const percentage = z.number().min(0).max(100).nullable();

const measurement = z.object({
	value: z.number(),
	unit: z.string().nullable(),
});
const optionalMeasurement = measurement.nullable();

export const lightBulb = z.object({
	type: z.literal("light_bulb"),
	...common,
	light: z.object({
		entityId: id,
		/** Null when the bulb cannot be reached, which is not the same as off. */
		isOn: z.boolean().nullable(),
		/** From 0 to 1. Only known while the bulb is on. */
		brightness: z.number().min(0).max(1).nullable(),
		/** CSS color. Only known while the bulb is on. */
		color: z
			.string()
			.regex(/^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/)
			.nullable(),
		supportsColor: z.boolean().nullable(),
	}),
});

/** As Home Assistant names them. Anything else is unknown, and never a guess. */
export const lockStatus = z.enum([
	"locked",
	"locking",
	"unlocked",
	"unlocking",
	"open",
	"opening",
	"jammed",
	"unknown",
]);

/** A lock that Okaeri can lock, and only that (F9). */
export const doorLock = z.object({
	type: z.literal("door_lock"),
	...common,
	lock: z.object({
		entityId: id,
		status: lockStatus,
		changedBy: z.string().nullable(),
	}),
	/** False when the lock itself is set to ignore Home Assistant. */
	isRemotelyControllable: z.boolean(),
	battery: percentage,
});

/** Statuses from which locking makes sense. */
export const LOCKABLE_STATUSES: readonly LockStatus[] = [
	"unlocked",
	"open",
	"jammed",
];

export const climateSensor = z.object({
	type: z.literal("climate_sensor"),
	...common,
	temperature: optionalMeasurement,
	humidity: optionalMeasurement,
	pressure: optionalMeasurement,
	battery: percentage,
});

/** A wireless button. Home Assistant reacts to it, Okaeri only reads its battery. */
export const switchDevice = z.object({
	type: z.literal("switch"),
	...common,
	battery: percentage,
});

/** Only the apparent power and the consumption are displayed for now. */
export const electricityMeter = z.object({
	type: z.literal("electricity_meter"),
	...common,
	consumption: optionalMeasurement,
	consumptionTier1: optionalMeasurement,
	consumptionTier2: optionalMeasurement,
	consumptionTier3: optionalMeasurement,
	consumptionTier4: optionalMeasurement,
	consumptionTier5: optionalMeasurement,
	consumptionTier6: optionalMeasurement,
	injectedEnergy: optionalMeasurement,
	activePower: optionalMeasurement,
	activePowerPhaseB: optionalMeasurement,
	totalActivePower: optionalMeasurement,
	apparentPower: optionalMeasurement,
	current: optionalMeasurement,
	currentPhaseB: optionalMeasurement,
	currentPhaseC: optionalMeasurement,
	voltage: optionalMeasurement,
	voltagePhaseB: optionalMeasurement,
	voltagePhaseC: optionalMeasurement,
});

export const car = z.object({
	type: z.literal("car"),
	...common,
	battery: percentage,
	/** Level at which the charge stops. */
	targetCharge: percentage,
	range: optionalMeasurement,
	mileage: optionalMeasurement,
	isPlugged: z.boolean().nullable(),
	isCharging: z.boolean().nullable(),
	isFlapOpen: z.boolean().nullable(),
	remainingChargingMinutes: z.number().nullable(),
	/** Sensitive: never logged, and only shown on the map of the car. */
	coordinates: z
		.object({
			latitude: z.number().min(-90).max(90),
			longitude: z.number().min(-180).max(180),
		})
		.nullable(),
});

/** What a card can display. One more type of device is one more member. */
export const device = z.discriminatedUnion("type", [
	lightBulb,
	doorLock,
	climateSensor,
	switchDevice,
	electricityMeter,
	car,
]);

export type Room = z.infer<typeof room>;
export type LightBulb = z.infer<typeof lightBulb>;
export type LockStatus = z.infer<typeof lockStatus>;
export type DoorLock = z.infer<typeof doorLock>;
export type Measurement = z.infer<typeof measurement>;
export type ClimateSensor = z.infer<typeof climateSensor>;
export type ElectricityMeter = z.infer<typeof electricityMeter>;
export type Car = z.infer<typeof car>;
export type Device = z.infer<typeof device>;
