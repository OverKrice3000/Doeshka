CREATE TABLE `recipe_ingredients` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`recipe_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`quantity` real,
	`unit` text NOT NULL,
	`is_optional` integer DEFAULT false NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recipe_ingredients_recipe_product_unique` ON `recipe_ingredients` (`recipe_id`,`product_id`);--> statement-breakpoint
CREATE INDEX `recipe_ingredients_product_id_idx` ON `recipe_ingredients` (`product_id`);--> statement-breakpoint
CREATE TABLE `recipes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`instructions` text DEFAULT '' NOT NULL,
	`servings` integer,
	`cook_minutes` integer,
	`source_url` text
);
