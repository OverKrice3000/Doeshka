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

it('matches at the start of the name come first, then at the start of a word, then the rest', () => {
  const list = [product('Замолотый кофе', 9), product('Топлёное молоко', 5), product('Молоко', 1), product('Сыр', 99)];
  expect(names('мол', list)).toEqual(['Молоко', 'Топлёное молоко', 'Замолотый кофе']);
});

it('within a group, sorts by frequency, then by recency', () => {
  const list = [
    product('Молоко А', 2, '2026-01-01T00:00:00Z'),
    product('Молоко Б', 2, '2026-02-01T00:00:00Z'),
    product('Молоко В', 5),
    product('Молоко Г', 2),
  ];
  expect(names('молоко', list)).toEqual(['Молоко В', 'Молоко Б', 'Молоко А', 'Молоко Г']);
});

it('ignores case, ё and spaces; a word may follow a hyphen or a bracket', () => {
  expect(names(' СГУЩЕН', [product('Сгущёнка')])).toEqual(['Сгущёнка']);
  expect(names('кола', [product('Кока-кола'), product('Шоколад')])).toEqual(['Кока-кола', 'Шоколад']);
});

it('at most 8 options including "create"', () => {
  const list = Array.from({ length: 12 }, (_, i) => product(`Сыр ${i}`));
  expect(suggestProducts(list, 'сыр')).toMatchObject({ canCreate: true, items: { length: 7 } });
  expect(suggestProducts([...list, product('Сыр')], 'Сыр')).toMatchObject({ canCreate: false, items: { length: 8 } });
});

it('an empty query shows frequent products and does not offer to create one', () => {
  const result = suggestProducts([product('А', 1), product('Б', 3)], '  ');
  expect(result.items.map((p) => p.name)).toEqual(['Б', 'А']);
  expect(result.canCreate).toBe(false);
});
