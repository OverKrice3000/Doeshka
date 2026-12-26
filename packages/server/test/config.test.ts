import { expect, it } from 'vitest';
import { loadConfig } from '../src/config';

const env = { BOT_TOKEN: '1:abc', ALLOWED_USER_IDS: '42, 7', APP_URL: 'https://example.test/doeshka' };

it('разбирает список ID и дополняет адрес слэшем', () => {
  const config = loadConfig(env);
  expect([...config.ALLOWED_USER_IDS]).toEqual([42, 7]);
  expect(config.APP_URL).toBe('https://example.test/doeshka/');
});

it('называет неверные переменные, но не показывает значения', () => {
  const bad = { ...env, BOT_TOKEN: 'my-secret', ALLOWED_USER_IDS: '' };
  expect(() => loadConfig(bad)).toThrow(/BOT_TOKEN[\s\S]*ALLOWED_USER_IDS: не задано/);
  expect(() => loadConfig(bad)).not.toThrow(/my-secret/);
});
