CREATE TABLE `digests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`is_daily` integer NOT NULL,
	`message_id` integer,
	`lot_ids` text NOT NULL,
	`sent_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `digests_user_message_unique` ON `digests` (`user_id`,`message_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `digests_user_daily_unique` ON `digests` (`user_id`,`date`) WHERE "digests"."is_daily" = 1;--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`lot_id` integer NOT NULL,
	`kind` text NOT NULL,
	`sent_at` text NOT NULL,
	FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_user_lot_kind_unique` ON `notifications` (`user_id`,`lot_id`,`kind`);--> statement-breakpoint
CREATE INDEX `notifications_lot_id_idx` ON `notifications` (`lot_id`);