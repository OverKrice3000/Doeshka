import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, settingsSchema, type Settings } from '@doeshka/core';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema';

export const DB_FILE = 'doeshka.db';

/** Accepts both the database and a transaction. */
export type Orm = Pick<
  BetterSQLite3Database<typeof schema>,
  'select' | 'insert' | 'update' | 'delete' | 'transaction'
>;

export interface Db {
  orm: BetterSQLite3Database<typeof schema>;
  ping(): boolean;
  close(): void;
}

/** Opens the database, applies migrations and creates the settings row. */
export function openDatabase(dataDir: string, migrationsDir: string): Db {
  mkdirSync(dataDir, { recursive: true });
  const sqlite = new Database(join(dataDir, DB_FILE));
  try {
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');
    sqlite.pragma('busy_timeout = 5000');
    const orm = drizzle(sqlite, { schema });
    migrate(orm, { migrationsFolder: migrationsDir });
    orm.insert(schema.settings).values({ id: 1, ...DEFAULT_SETTINGS }).onConflictDoNothing().run();
    return {
      orm,
      ping: () => {
        try {
          sqlite.prepare('SELECT id FROM settings').get();
          return true;
        } catch {
          return false;
        }
      },
      close: () => {
        sqlite.close();
      },
    };
  } catch (error) {
    sqlite.close();
    throw error;
  }
}

export function readSettings(orm: Orm): Settings {
  const row = orm.select().from(schema.settings).where(eq(schema.settings.id, 1)).get();
  return settingsSchema.parse(row);
}
