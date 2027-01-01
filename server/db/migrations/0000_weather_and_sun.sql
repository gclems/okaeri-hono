CREATE TABLE `hourly_forecasts` (
	`device_id` text NOT NULL,
	`at` text NOT NULL,
	`condition` text,
	`temperature` real,
	`temperature_unit` text,
	`humidity` real,
	PRIMARY KEY(`device_id`, `at`)
);
--> statement-breakpoint
CREATE TABLE `sun_phases` (
	`date` text PRIMARY KEY NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`sunrise_at` text,
	`sunrise_azimuth` real,
	`sunset_at` text,
	`sunset_azimuth` real,
	`solar_noon_at` text,
	`solar_noon_elevation` real,
	`solar_midnight_at` text,
	`solar_midnight_elevation` real
);
