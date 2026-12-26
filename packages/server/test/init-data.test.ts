import { describe, expect, it } from 'vitest';
import { verifyInitData } from '../src/http/init-data';
import { NOW, signInitData, TOKEN } from './helpers';

describe('verifyInitData', () => {
  it('принимает верную подпись, поле signature входит в неё', () => {
    expect(verifyInitData(signInitData({ signature: 'abc' }), TOKEN, NOW)).toEqual({
      ok: true,
      user: { id: 42, first_name: 'Аня' },
    });
  });

  it('совпадает с эталоном, посчитанным отдельно через openssl', () => {
    const initData =
      'auth_date=1766700000&query_id=AAA&user=%7B%22id%22%3A42%2C%22first_name%22%3A%22A%22%7D&hash=405686c668387b0f8f4fb7d4ef841d9fb30e7cfb5663d4001a1c703628193473';
    expect(verifyInitData(initData, '1:test', new Date(1766700100_000)).ok).toBe(true);
  });

  it.each([
    ['пустая строка', ''],
    ['нет hash', 'auth_date=1&user=%7B%7D'],
    ['hash не той длины', 'auth_date=1&hash=abcd'],
    ['подменённый пользователь', signInitData().replace('42', '43')],
    ['подпись другого бота', signInitData({}, '2:other')],
    ['нет user', signInitData({ user: undefined })],
    ['user не JSON', signInitData({ user: '{' })],
    ['дата из будущего', signInitData({ auth_date: String(NOW.getTime() / 1000 + 3600) })],
    ['дата не число', signInitData({ auth_date: 'x' })],
  ])('отклоняет: %s', (_name, initData) => {
    expect(verifyInitData(initData, TOKEN, NOW)).toEqual({ ok: false, reason: 'unauthorized' });
  });

  it('действует ровно 24 часа', () => {
    const day = 24 * 60 * 60;
    const at = (age: number) => signInitData({ auth_date: String(NOW.getTime() / 1000 - age) });
    expect(verifyInitData(at(day), TOKEN, NOW).ok).toBe(true);
    expect(verifyInitData(at(day + 1), TOKEN, NOW)).toEqual({ ok: false, reason: 'expired' });
  });
});
