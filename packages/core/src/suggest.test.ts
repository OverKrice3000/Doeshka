import { expect, it } from 'vitest';
import { suggestProducts, type SuggestCandidate } from './suggest';
import { normalizeName } from './text';

const product = (name: string, useCount = 0, lastUsedAt: string | null = null): SuggestCandidate => ({
  name,
  nameNormalized: normalizeName(name),
  useCount,
  lastUsedAt,
});
const names = (query: string, list: SuggestCandidate[]) => suggestProducts(list, query).items.map((p) => p.name);

it('сначала начало названия, затем начало слова, затем остальное', () => {
  const list = [product('Замолотый кофе', 9), product('Топлёное молоко', 5), product('Молоко', 1), product('Сыр', 99)];
  expect(names('мол', list)).toEqual(['Молоко', 'Топлёное молоко', 'Замолотый кофе']);
});

it('внутри группы — по частоте, потом по давности', () => {
  const list = [
    product('Молоко А', 2, '2026-01-01T00:00:00Z'),
    product('Молоко Б', 2, '2026-02-01T00:00:00Z'),
    product('Молоко В', 5),
    product('Молоко Г', 2),
  ];
  expect(names('молоко', list)).toEqual(['Молоко В', 'Молоко Б', 'Молоко А', 'Молоко Г']);
});

it('регистр, ё и пробелы не важны, слово может идти после дефиса или скобки', () => {
  expect(names(' СГУЩЕН', [product('Сгущёнка')])).toEqual(['Сгущёнка']);
  expect(names('кола', [product('Кока-кола'), product('Шоколад')])).toEqual(['Кока-кола', 'Шоколад']);
});

it('не больше 8 вариантов вместе с «Создать»', () => {
  const list = Array.from({ length: 12 }, (_, i) => product(`Сыр ${i}`));
  expect(suggestProducts(list, 'сыр')).toMatchObject({ canCreate: true, items: { length: 7 } });
  expect(suggestProducts([...list, product('Сыр')], 'Сыр')).toMatchObject({ canCreate: false, items: { length: 8 } });
});

it('пустой запрос показывает частые продукты и не предлагает создать', () => {
  const result = suggestProducts([product('А', 1), product('Б', 3)], '  ');
  expect(result.items.map((p) => p.name)).toEqual(['Б', 'А']);
  expect(result.canCreate).toBe(false);
});
