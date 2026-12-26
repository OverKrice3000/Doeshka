import { expect, it } from 'vitest';
import { formatDate, formatDays, formatMinutes, formatNumber, normalizeName } from './text';

it('a name is normalized', () => {
  expect(normalizeName('  Сгущёнка   ВАРЁНАЯ ')).toBe('сгущенка вареная');
});

it.each([
  [0, '0 дней'], [1, '1 день'], [2, '2 дня'], [5, '5 дней'], [11, '11 дней'],
  [12, '12 дней'], [21, '21 день'], [24, '24 дня'], [111, '111 дней'],
])('%i → %s', (count, text) => {
  expect(formatDays(count)).toBe(text);
});

it('the year is shown only if the date is in another year and far away', () => {
  expect(formatDate('2026-12-05', '2026-12-01')).toBe('5 дек');
  expect(formatDate('2027-01-01', '2026-12-26')).toBe('1 янв');
  expect(formatDate('2027-11-01', '2026-12-26')).toBe('1 ноя 2027');
});

it('cooking time and fractional numbers', () => {
  expect([5, 60, 90].map(formatMinutes)).toEqual(['5 мин', '1 ч', '1 ч 30 мин']);
  expect(formatNumber(0.1 + 0.2)).toBe('0,3');
});
