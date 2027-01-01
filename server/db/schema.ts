import { primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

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
