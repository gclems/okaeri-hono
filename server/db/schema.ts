import {
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";

// Only what Home Assistant does not give again (F11). Instants are UTC texts, as
// written by `toISOString`, and days are those of Paris.

export const hourlyForecasts = sqliteTable(
	"hourly_forecasts",
	{
		deviceId: text("device_id").notNull(),
		at: text("at").notNull(),
		condition: text("condition"),
		temperature: real("temperature"),
		temperatureUnit: text("temperature_unit"),
		humidity: real("humidity"),
	},
	(table) => [primaryKey({ columns: [table.deviceId, table.at] })],
);

export const sunPhases = sqliteTable("sun_phases", {
	date: text("date").primaryKey(),
	/** Where it was asked for: after a move, other phases are needed. */
	latitude: real("latitude").notNull(),
	longitude: real("longitude").notNull(),
	sunriseAt: text("sunrise_at"),
	sunriseAzimuth: real("sunrise_azimuth"),
	sunsetAt: text("sunset_at"),
	sunsetAzimuth: real("sunset_azimuth"),
	solarNoonAt: text("solar_noon_at"),
	solarNoonElevation: real("solar_noon_elevation"),
	solarMidnightAt: text("solar_midnight_at"),
	solarMidnightElevation: real("solar_midnight_elevation"),
});

export const journalEvents = sqliteTable(
	"journal_events",
	{
		/** In the order of recording, which a wrong clock cannot change. */
		id: integer("id").primaryKey(),
		entityId: text("entity_id").notNull(),
		/** Null when unavailable or unknown (C8). */
		value: text("value"),
		attributes: text("attributes", { mode: "json" })
			.$type<Record<string, unknown>>()
			.notNull(),
		/** "value", or the name of an attribute. */
		changes: text("changes", { mode: "json" }).$type<string[]>().notNull(),
		at: text("at").notNull(),
	},
	// SQLite adds the id to it, so that the latest event is found at once.
	(table) => [index("journal_events_entity_id").on(table.entityId)],
);
