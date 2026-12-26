import { describe, expect, it } from 'vitest';
import { verifyInitData } from '../src/http/init-data';
import { NOW, signInitData, TOKEN } from './helpers';

describe('verifyInitData', () => {
  it('accepts a valid signature; the signature field is part of the signed data', () => {
    expect(verifyInitData(signInitData({ signature: 'abc' }), TOKEN, NOW)).toEqual({
      ok: true,
      user: { id: 42, first_name: 'Аня' },
    });
  });

  it('matches a reference value computed separately with openssl', () => {
    const initData =
      'auth_date=1766700000&query_id=AAA&user=%7B%22id%22%3A42%2C%22first_name%22%3A%22A%22%7D&hash=405686c668387b0f8f4fb7d4ef841d9fb30e7cfb5663d4001a1c703628193473';
    expect(verifyInitData(initData, '1:test', new Date(1766700100_000)).ok).toBe(true);
  });

  it.each([
    ['empty string', ''],
    ['no hash', 'auth_date=1&user=%7B%7D'],
    ['hash of the wrong length', 'auth_date=1&hash=abcd'],
    ['tampered user', signInitData().replace('42', '43')],
    ["another bot's signature", signInitData({}, '2:other')],
    ['no user', signInitData({ user: undefined })],
    ['user is not JSON', signInitData({ user: '{' })],
    ['date in the future', signInitData({ auth_date: String(NOW.getTime() / 1000 + 3600) })],
    ['date is not a number', signInitData({ auth_date: 'x' })],
  ])('rejects: %s', (_name, initData) => {
    expect(verifyInitData(initData, TOKEN, NOW)).toEqual({ ok: false, reason: 'unauthorized' });
  });

  it('is valid for exactly 24 hours', () => {
    const day = 24 * 60 * 60;
    const at = (age: number) => signInitData({ auth_date: String(NOW.getTime() / 1000 - age) });
    expect(verifyInitData(at(day), TOKEN, NOW).ok).toBe(true);
    expect(verifyInitData(at(day + 1), TOKEN, NOW)).toEqual({ ok: false, reason: 'expired' });
  });
});
