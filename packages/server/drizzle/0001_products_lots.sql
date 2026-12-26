CREATE TABLE `lots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`quantity` real NOT NULL,
	`unit` text NOT NULL,
	`place` text NOT NULL,
	`purchased_on` text NOT NULL,
	`expires_on` text NOT NULL,
	`opened_on` text,
	`status` text DEFAULT 'active' NOT NULL,
	`closed_at` text,
	`snoozed_until` text,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `lots_status_idx` ON `lots` (`status`);--> statement-breakpoint
CREATE INDEX `lots_product_id_idx` ON `lots` (`product_id`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`name_normalized` text NOT NULL,
	`category` text NOT NULL,
	`default_unit` text NOT NULL,
	`default_place` text NOT NULL,
	`default_shelf_days` integer,
	`after_open_days` integer,
	`buffer_days` integer,
	`is_staple` integer DEFAULT false NOT NULL,
	`use_count` integer DEFAULT 0 NOT NULL,
	`last_used_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_name_normalized_unique` ON `products` (`name_normalized`);