import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SETTINGS } from '@doeshka/core';
import { expect, it } from 'vitest';
import { backupDatabase } from '../src/db/backup';
import { openDatabase, readSettings } from '../src/db/index';
import { settings } from '../src/db/schema';
import { MIGRATIONS_DIR, tempDir } from './helpers';

it('повторный запуск не сбрасывает настройки', () => {
  const dir = tempDir();
  const first = openDatabase(dir, MIGRATIONS_DIR);
  expect(readSettings(first.orm)).toEqual(DEFAULT_SETTINGS);
  first.orm.update(settings).set({ digestTime: '08:30' }).run();
  first.close();

  const second = openDatabase(dir, MIGRATIONS_DIR);
  expect(readSettings(second.orm).digestTime).toBe('08:30');
  second.close();
});

it('бэкап открытой базы читается, хранятся 10 последних', async () => {
  const dir = tempDir();
  expect(await backupDatabase(dir, new Date())).toBeNull();

  const db = openDatabase(dir, MIGRATIONS_DIR);
  db.orm.update(settings).set({ digestTime: '07:00' }).run();
  for (let day = 1; day <= 12; day++) await backupDatabase(dir, new Date(Date.UTC(2026, 0, day)));
  db.close();

  const files = readdirSync(join(dir, 'backups')).sort();
  expect(files).toHaveLength(10);
  expect(files[0]).toBe('doeshka-20260103T000000000Z.db');

  const { default: Database } = await import('better-sqlite3');
  const copy = new Database(join(dir, 'backups', files[9]!), { readonly: true });
  expect(copy.prepare('SELECT digest_time FROM settings').get()).toEqual({ digest_time: '07:00' });
  copy.close();
});
