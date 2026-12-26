import { CATEGORIES, LOT_STATUSES, PLACES, RECIPE_UNITS, UNITS, type NotificationKind } from '@doeshka/core';
import { sql } from 'drizzle-orm';
import { check, index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Одна строка с id = 1. */
export const settings = sqliteTable(
  'settings',
  {
    id: integer('id').primaryKey(),
    timezone: text('timezone').notNull(),
    digestTime: text('digest_time').notNull(),
    bufferPercent: integer('buffer_percent').notNull(),
    bufferMinDays: integer('buffer_min_days').notNull(),
    bufferMaxDays: integer('buffer_max_days').notNull(),
  },
  (table) => [check('settings_single_row', sql`${table.id} = 1`)],
);

/** Справочник продуктов. */
export const products = sqliteTable('products', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  nameNormalized: text('name_normalized').notNull().unique(),
  category: text('category', { enum: CATEGORIES }).notNull(),
  defaultUnit: text('default_unit', { enum: UNITS }).notNull(),
  defaultPlace: text('default_place', { enum: PLACES }).notNull(),
  defaultShelfDays: integer('default_shelf_days'),
  afterOpenDays: integer('after_open_days'),
  bufferDays: integer('buffer_days'),
  isStaple: integer('is_staple', { mode: 'boolean' }).notNull().default(false),
  useCount: integer('use_count').notNull().default(0),
  lastUsedAt: text('last_used_at'),
});

/** Покупки. Две упаковки с разными сроками — две записи. */
export const lots = sqliteTable(
  'lots',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    note: text('note').notNull().default(''),
    quantity: real('quantity').notNull(),
    unit: text('unit', { enum: UNITS }).notNull(),
    place: text('place', { enum: PLACES }).notNull(),
    purchasedOn: text('purchased_on').notNull(),
    expiresOn: text('expires_on').notNull(),
    openedOn: text('opened_on'),
    status: text('status', { enum: LOT_STATUSES }).notNull().default('active'),
    closedAt: text('closed_at'),
    snoozedUntil: text('snoozed_until'),
  },
  (table) => [index('lots_status_idx').on(table.status), index('lots_product_id_idx').on(table.productId)],
);

/** О чём пользователю уже напоминали. Запись появляется только после успешной отправки. */
export const notifications = sqliteTable(
  'notifications',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    lotId: integer('lot_id')
      .notNull()
      .references(() => lots.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<NotificationKind>().notNull(),
    sentAt: text('sent_at').notNull(),
  },
  (table) => [
    uniqueIndex('notifications_user_lot_kind_unique').on(table.userId, table.lotId, table.kind),
    index('notifications_lot_id_idx').on(table.lotId),
  ],
);

/** Отправленные сводки: по ним сообщение перерисовывается после нажатия, а планировщик не шлёт вторую за день. */
export const digests = sqliteTable(
  'digests',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    /** Календарный день пользователя. */
    date: text('date').notNull(),
    /** Ежедневная или по команде /today. */
    isDaily: integer('is_daily', { mode: 'boolean' }).notNull(),
    /** Пусто, если в этот день сообщать было не о чем или Telegram отказал в отправке. */
    messageId: integer('message_id'),
    lotIds: text('lot_ids', { mode: 'json' }).$type<number[]>().notNull(),
    sentAt: text('sent_at').notNull(),
  },
  (table) => [
    uniqueIndex('digests_user_message_unique').on(table.userId, table.messageId),
    uniqueIndex('digests_user_daily_unique')
      .on(table.userId, table.date)
      .where(sql`${table.isDaily} = 1`),
  ],
);

export const recipes = sqliteTable('recipes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull(),
  instructions: text('instructions').notNull().default(''),
  servings: integer('servings'),
  cookMinutes: integer('cook_minutes'),
  sourceUrl: text('source_url'),
});

export const recipeIngredients = sqliteTable(
  'recipe_ingredients',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    recipeId: integer('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    /** Пусто — «по вкусу». */
    quantity: real('quantity'),
    unit: text('unit', { enum: RECIPE_UNITS }).notNull(),
    isOptional: integer('is_optional', { mode: 'boolean' }).notNull().default(false),
    position: integer('position').notNull(),
  },
  (table) => [
    uniqueIndex('recipe_ingredients_recipe_product_unique').on(table.recipeId, table.productId),
    index('recipe_ingredients_product_id_idx').on(table.productId),
  ],
);
