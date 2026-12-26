import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { onTestFinished } from 'vitest';

export const TOKEN = '1:test-token';
export const NOW = new Date('2026-12-26T12:00:00Z');
export const MIGRATIONS_DIR = resolve(import.meta.dirname, '../drizzle');

export function signInitData(patch: Record<string, string | undefined> = {}, token = TOKEN): string {
  const fields = {
    auth_date: String(NOW.getTime() / 1000 - 60),
    query_id: 'q1',
    user: JSON.stringify({ id: 42, first_name: 'Аня' }),
    ...patch,
  };
  const entries = Object.entries(fields).filter((entry): entry is [string, string] => entry[1] !== undefined);
  const text = entries.map(([key, value]) => `${key}=${value}`).sort().join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const params = new URLSearchParams(entries);
  params.set('hash', createHmac('sha256', secret).update(text).digest('hex'));
  return params.toString();
}

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'doeshka-'));
  onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}
