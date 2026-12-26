import { CATEGORIES, LOT_STATUSES, PLACES, UNITS } from '@doeshka/core';
import { sql } from 'drizzle-orm';
import { check, index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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
