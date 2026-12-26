import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { DB_FILE } from './index';

const KEEP = 10;
const NAME = /^doeshka-\d{8}T\d{9}Z\.db$/;

/** Делает копию механизмом SQLite: она целая, даже если приложение сейчас пишет в базу. */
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

  // Имена содержат время, поэтому сортировка по имени — это сортировка по возрасту.
  const old = readdirSync(dir).filter((name) => NAME.test(name)).sort().slice(0, -KEEP);
  for (const name of old) rmSync(join(dir, name));
  return target;
}
