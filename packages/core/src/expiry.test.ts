import { describe, expect, it } from 'vitest';
import { bufferDays, computeExpiry, type ExpiryInput } from './expiry';
import { DEFAULT_SETTINGS } from './settings';

const TODAY = '2026-12-01';
const base: ExpiryInput = {
  purchasedOn: '2026-12-01',
  expiresOn: '2026-12-11',
  openedOn: null,
  afterOpenDays: null,
  productBufferDays: null,
};
const compute = (patch: Partial<ExpiryInput>, today = TODAY) =>
  computeExpiry({ ...base, ...patch }, DEFAULT_SETTINGS, today);

describe('надёжный срок, случаи из раздела 6.1', () => {
  it('10 дней: запас 1', () => {
    expect(compute({})).toMatchObject({ useBy: '2026-12-10', hardExpiry: '2026-12-11', daysLeft: 9 });
  });

  it('40 дней: запас 4', () => {
    expect(compute({ expiresOn: '2027-01-10' }).useBy).toBe('2027-01-06');
  });

  it('365 дней: запас ограничен 14 днями', () => {
    expect(bufferDays(365, null, DEFAULT_SETTINGS)).toBe(14);
    expect(compute({ expiresOn: '2027-12-01' }).useBy).toBe('2027-11-17');
  });

  it('вскрытие сокращает оба срока', () => {
    expect(compute({ openedOn: '2026-12-03', afterOpenDays: 3 })).toMatchObject({
      useBy: '2026-12-06',
      hardExpiry: '2026-12-06',
    });
  });

  it('куплено и истекает в один день', () => {
    expect(compute({ expiresOn: '2026-12-01' })).toMatchObject({ useBy: '2026-12-01', state: 'today' });
  });
});

describe('другие случаи срока', () => {
  it('вскрытие не продлевает срок на упаковке', () => {
    expect(compute({ openedOn: '2026-12-10', afterOpenDays: 30 })).toMatchObject({
      useBy: '2026-12-10',
      hardExpiry: '2026-12-11',
    });
  });

  it('вскрытие не влияет, если срок после вскрытия неизвестен', () => {
    expect(compute({ openedOn: '2026-12-03' })).toEqual(compute({}));
  });

  it('запас продукта заменяет расчётный и не ограничивается настройками', () => {
    expect(compute({ productBufferDays: 0 }).useBy).toBe('2026-12-11');
    expect(bufferDays(365, 30, DEFAULT_SETTINGS)).toBe(30);
  });

  it('процент и границы берутся из настроек', () => {
    const settings = { ...DEFAULT_SETTINGS, bufferPercent: 50, bufferMaxDays: 100 };
    expect(computeExpiry(base, settings, TODAY).useBy).toBe('2026-12-06');
  });

  it('половина дня округляется вверх', () => {
    expect(bufferDays(14, null, DEFAULT_SETTINGS)).toBe(1);
    expect(bufferDays(15, null, DEFAULT_SETTINGS)).toBe(2);
    expect(bufferDays(25, null, DEFAULT_SETTINGS)).toBe(3);
  });
});

describe('состояния', () => {
  // use_by 2026-12-10, настоящий срок 2026-12-11
  it.each([
    ['2026-12-06', 4, 'ok'],
    ['2026-12-07', 3, 'soon'],
    ['2026-12-09', 1, 'soon'],
    ['2026-12-10', 0, 'today'],
    ['2026-12-11', -1, 'today'],
    ['2026-12-12', -2, 'expired'],
  ])('%s: осталось %i, %s', (today, daysLeft, state) => {
    expect(compute({}, today)).toMatchObject({ daysLeft, state });
  });
});
