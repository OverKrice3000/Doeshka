import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { DB_FILE } from './index';

const KEEP = 10;
const NAME = /^doeshka-\d{8}T\d{9}Z\.db$/;

/** Copies the database with SQLite's own backup: the copy is consistent even if the app is writing. */
export async function backupDatabase(dataDir: string, now: Date): Promise<string | null> {
  const source = join(dataDir, DB_FILE);
  if (!existsSync(source)) return null;

  const dir = join(dataDir, 'backups');
  mkdirSync(dir, { recursive: true });
  const target = join(dir, `doeshka-${now.toISOString().replace(/[-:.]/g, '')}.db`);
  const partial = `${target}.partial`;

  const sqlite = new Database(source, { fileMustExist: true });
  try {
    await sqlite.backup(partial);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  } finally {
    sqlite.close();
  }
  renameSync(partial, target);

  // Names contain the time, so sorting by name is sorting by age.
  const old = readdirSync(dir).filter((name) => NAME.test(name)).sort().slice(0, -KEEP);
  for (const name of old) rmSync(join(dir, name));
  return target;
}
