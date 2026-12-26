import { describe, expect, it } from 'vitest';
import { notificationKind, selectForDaily, selectForToday } from './digest';

const TODAY = '2026-12-26';
const soon = { id: 1, state: 'soon' as const, daysLeft: 2, snoozedUntil: null as string | null };
const nothingSent = { today: TODAY, lastDailyOn: null, wasSent: () => false };
const allSent = { today: TODAY, lastDailyOn: '2026-12-25', wasSent: () => true };

describe('вид напоминания', () => {
  it.each([
    ['ok', 4, null],
    ['soon', 3, 'soon'],
    ['soon', 2, 'soon'],
    ['soon', 1, 'tomorrow'],
    ['today', 0, 'due:2026-12-26'],
    ['today', -2, 'due:2026-12-26'],
    ['expired', -3, 'expired'],
  ] as const)('%s, дней: %i → %s', (state, daysLeft, kind) => {
    expect(notificationKind({ state, daysLeft }, TODAY)).toBe(kind);
  });
});

describe('ежедневная сводка', () => {
  it('берёт только то, о чём ещё не напоминали', () => {
    const lots = [soon, { ...soon, id: 2 }, { ...soon, id: 3, state: 'ok' as const, daysLeft: 9 }];
    const result = selectForDaily(lots, { ...nothingSent, wasSent: (lot) => lot.id === 1 });
    expect(result.map(({ lot, kind }) => [lot.id, kind])).toEqual([[2, 'soon']]);
  });

  it('новый вид напоминания приходит после старого', () => {
    const lot = { ...soon, daysLeft: 1 };
    expect(selectForDaily([lot], { ...allSent, wasSent: (_lot, kind) => kind === 'soon' })).toHaveLength(1);
  });

  it('отложенный продукт скрыт до назначенной даты', () => {
    expect(selectForDaily([{ ...soon, snoozedUntil: '2026-12-27' }], nothingSent)).toEqual([]);
  });

  it('в назначенную дату отложенный приходит, даже если такой вид уже был', () => {
    expect(selectForDaily([{ ...soon, snoozedUntil: TODAY }], allSent)).toHaveLength(1);
  });

  it('если в назначенную дату сводки не было, отложенный приходит в следующей и только раз', () => {
    const lot = { ...soon, snoozedUntil: '2026-12-25' };
    expect(selectForDaily([lot], { ...allSent, lastDailyOn: '2026-12-24' })).toHaveLength(1);
    expect(selectForDaily([lot], { ...allSent, lastDailyOn: '2026-12-25' })).toEqual([]);
  });
});

it('по команде видно всё срочное, кроме отложенного', () => {
  const lots = [soon, { ...soon, id: 2, snoozedUntil: '2026-12-27' }, { ...soon, id: 3, state: 'ok' as const, daysLeft: 5 }];
  expect(selectForToday(lots, TODAY).map((lot) => lot.id)).toEqual([1]);
});
