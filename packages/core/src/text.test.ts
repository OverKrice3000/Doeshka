import { expect, it } from 'vitest';
import { formatDate, formatDays, normalizeName } from './text';

it('название приводится к единому виду', () => {
  expect(normalizeName('  Сгущёнка   ВАРЁНАЯ ')).toBe('сгущенка вареная');
});

it.each([
  [0, '0 дней'], [1, '1 день'], [2, '2 дня'], [5, '5 дней'], [11, '11 дней'],
  [12, '12 дней'], [21, '21 день'], [24, '24 дня'], [111, '111 дней'],
])('%i → %s', (count, text) => {
  expect(formatDays(count)).toBe(text);
});

it('год показывается, только если дата в другом году и далеко', () => {
  expect(formatDate('2026-12-05', '2026-12-01')).toBe('5 дек');
  expect(formatDate('2027-01-01', '2026-12-26')).toBe('1 янв');
  expect(formatDate('2027-11-01', '2026-12-26')).toBe('1 ноя 2027');
});
