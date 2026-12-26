import { createHmac } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { onTestFinished } from 'vitest';
import { createBot } from '../src/bot/bot';
import { openDatabase } from '../src/db/index';
import { createServer } from '../src/http/server';

export const TOKEN = '1:test-token';
export const APP_URL = 'https://example.test/doeshka/';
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

/** Сервер на временной базе. Часы можно переставить через clock.now. */
export async function setup({ botHealthy = true } = {}) {
  const dir = tempDir();
  const webDir = join(dir, 'web');
  mkdirSync(join(webDir, 'assets'), { recursive: true });
  writeFileSync(join(webDir, 'index.html'), '<title>Доешка</title>');
  writeFileSync(join(webDir, 'assets/app-abc.js'), '1');
  const db = openDatabase(join(dir, 'data'), MIGRATIONS_DIR);
  const clock = { now: NOW };
  const app = await createServer({
    db,
    botToken: TOKEN,
    allowedUserIds: new Set([42]),
    isBotHealthy: () => botHealthy,
    webDir,
    logLevel: 'silent',
    now: () => clock.now,
  });
  onTestFinished(async () => {
    await app.close();
    db.close();
  });

  const get = (url: string, initData?: string) =>
    app.inject({ url, headers: initData === undefined ? {} : { authorization: `tma ${initData}` } });

  /** Запрос от разрешённого пользователя. */
  async function call<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, payload?: object) {
    const authorization = `tma ${signInitData({ auth_date: String(Math.floor(clock.now.getTime() / 1000)) })}`;
    const response = await app.inject({
      method,
      url: `/api${path}`,
      headers: { authorization },
      ...(payload && { payload }),
    });
    return { status: response.statusCode, body: (response.body ? response.json() : null) as T };
  }
  return { db, clock, get, call };
}

export interface BotCall {
  method: string;
  payload: Record<string, unknown>;
}

/** Бот с поддельным Telegram. Ответ на следующие запросы можно подменить через respond.next. */
export function setupBot() {
  const db = openDatabase(join(tempDir(), 'data'), MIGRATIONS_DIR);
  onTestFinished(() => {
    db.close();
  });
  const clock = { now: NOW };
  const bot = createBot({
    token: TOKEN,
    allowedUserIds: new Set([42, 43]),
    appUrl: APP_URL,
    orm: db.orm,
    now: () => clock.now,
  });
  bot.botInfo = { id: 1, is_bot: true, first_name: 'Доешка', username: 'doeshka_bot' } as typeof bot.botInfo;
  const calls: BotCall[] = [];
  const respond: { next: ((call: BotCall) => object | undefined) | null } = { next: null };
  let messageId = 100;
  bot.api.config.use((_prev, method, payload) => {
    const call = { method, payload: payload as Record<string, unknown> };
    calls.push(call);
    const result = method === 'sendMessage' ? { message_id: ++messageId } : true;
    return Promise.resolve((respond.next?.(call) ?? { ok: true, result }) as never);
  });
  return { db, clock, bot, calls, respond };
}
