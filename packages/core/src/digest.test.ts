import { describe, expect, it } from 'vitest';
import { notificationKind, selectForDaily, selectForToday } from './digest';

const TODAY = '2026-12-26';
const soon = { id: 1, state: 'soon' as const, daysLeft: 2, snoozedUntil: null as string | null };
const nothingSent = { today: TODAY, lastDailyOn: null, wasSent: () => false };
const allSent = { today: TODAY, lastDailyOn: '2026-12-25', wasSent: () => true };

describe('reminder kind', () => {
  it.each([
    ['ok', 4, null],
    ['soon', 3, 'soon'],
    ['soon', 2, 'soon'],
    ['soon', 1, 'tomorrow'],
    ['today', 0, 'due:2026-12-26'],
    ['today', -2, 'due:2026-12-26'],
    ['expired', -3, 'expired'],
  ] as const)('%s, days left: %i → %s', (state, daysLeft, kind) => {
    expect(notificationKind({ state, daysLeft }, TODAY)).toBe(kind);
  });
});

describe('daily digest', () => {
  it('includes only what has not been reminded about yet', () => {
    const lots = [soon, { ...soon, id: 2 }, { ...soon, id: 3, state: 'ok' as const, daysLeft: 9 }];
    const result = selectForDaily(lots, { ...nothingSent, wasSent: (lot) => lot.id === 1 });
    expect(result.map(({ lot, kind }) => [lot.id, kind])).toEqual([[2, 'soon']]);
  });

  it('a new reminder kind comes after the old one', () => {
    const lot = { ...soon, daysLeft: 1 };
    expect(selectForDaily([lot], { ...allSent, wasSent: (_lot, kind) => kind === 'soon' })).toHaveLength(1);
  });

  it('a snoozed product is hidden until its date', () => {
    expect(selectForDaily([{ ...soon, snoozedUntil: '2026-12-27' }], nothingSent)).toEqual([]);
  });

  it('a snoozed product comes on its date even if this kind was already sent', () => {
    expect(selectForDaily([{ ...soon, snoozedUntil: TODAY }], allSent)).toHaveLength(1);
  });

  it('if there was no digest on that date, the snoozed product comes in the next one, and only once', () => {
    const lot = { ...soon, snoozedUntil: '2026-12-25' };
    expect(selectForDaily([lot], { ...allSent, lastDailyOn: '2026-12-24' })).toHaveLength(1);
    expect(selectForDaily([lot], { ...allSent, lastDailyOn: '2026-12-25' })).toEqual([]);
  });
});

it('the command shows everything urgent except snoozed products', () => {
  const lots = [soon, { ...soon, id: 2, snoozedUntil: '2026-12-27' }, { ...soon, id: 3, state: 'ok' as const, daysLeft: 5 }];
  expect(selectForToday(lots, TODAY).map((lot) => lot.id)).toEqual([1]);
});
