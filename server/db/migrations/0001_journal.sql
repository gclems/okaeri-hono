CREATE TABLE `journal_events` (
	`id` integer PRIMARY KEY NOT NULL,
	`entity_id` text NOT NULL,
	`value` text,
	`attributes` text NOT NULL,
	`changes` text NOT NULL,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `journal_events_entity_id` ON `journal_events` (`entity_id`);