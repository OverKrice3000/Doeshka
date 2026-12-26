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

describe('effective expiry, cases from section 6.1', () => {
  it('10 days: margin of 1', () => {
    expect(compute({})).toMatchObject({ useBy: '2026-12-10', hardExpiry: '2026-12-11', daysLeft: 9 });
  });

  it('40 days: margin of 4', () => {
    expect(compute({ expiresOn: '2027-01-10' }).useBy).toBe('2027-01-06');
  });

  it('365 days: margin is capped at 14 days', () => {
    expect(bufferDays(365, null, DEFAULT_SETTINGS)).toBe(14);
    expect(compute({ expiresOn: '2027-12-01' }).useBy).toBe('2027-11-17');
  });

  it('opening shortens both dates', () => {
    expect(compute({ openedOn: '2026-12-03', afterOpenDays: 3 })).toMatchObject({
      useBy: '2026-12-06',
      hardExpiry: '2026-12-06',
    });
  });

  it('bought and expires on the same day', () => {
    expect(compute({ expiresOn: '2026-12-01' })).toMatchObject({ useBy: '2026-12-01', state: 'today' });
  });
});

describe('other expiry cases', () => {
  it('opening does not extend the date on the package', () => {
    expect(compute({ openedOn: '2026-12-10', afterOpenDays: 30 })).toMatchObject({
      useBy: '2026-12-10',
      hardExpiry: '2026-12-11',
    });
  });

  it('opening has no effect if the shelf life after opening is unknown', () => {
    expect(compute({ openedOn: '2026-12-03' })).toEqual(compute({}));
  });

  it('a product margin replaces the computed one and is not limited by the settings', () => {
    expect(compute({ productBufferDays: 0 }).useBy).toBe('2026-12-11');
    expect(bufferDays(365, 30, DEFAULT_SETTINGS)).toBe(30);
  });

  it('the percentage and limits come from the settings', () => {
    const settings = { ...DEFAULT_SETTINGS, bufferPercent: 50, bufferMaxDays: 100 };
    expect(computeExpiry(base, settings, TODAY).useBy).toBe('2026-12-06');
  });

  it('half a day rounds up', () => {
    expect(bufferDays(14, null, DEFAULT_SETTINGS)).toBe(1);
    expect(bufferDays(15, null, DEFAULT_SETTINGS)).toBe(2);
    expect(bufferDays(25, null, DEFAULT_SETTINGS)).toBe(3);
  });
});

describe('states', () => {
  // use_by 2026-12-10, hard expiry 2026-12-11
  it.each([
    ['2026-12-06', 4, 'ok'],
    ['2026-12-07', 3, 'soon'],
    ['2026-12-09', 1, 'soon'],
    ['2026-12-10', 0, 'today'],
    ['2026-12-11', -1, 'today'],
    ['2026-12-12', -2, 'expired'],
  ])('%s: %i left, %s', (today, daysLeft, state) => {
    expect(compute({}, today)).toMatchObject({ daysLeft, state });
  });
});
