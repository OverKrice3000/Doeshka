import { sql } from 'drizzle-orm';
import { check, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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
