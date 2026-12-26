CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`timezone` text NOT NULL,
	`digest_time` text NOT NULL,
	`buffer_percent` integer NOT NULL,
	`buffer_min_days` integer NOT NULL,
	`buffer_max_days` integer NOT NULL,
	CONSTRAINT "settings_single_row" CHECK("settings"."id" = 1)
);
