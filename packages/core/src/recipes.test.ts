import { describe, expect, it } from 'vitest';
import type { ExpiryState } from './expiry';
import type { Lot } from './lots';
import {
  compareRecipes,
  countIngredients,
  formatStock,
  ingredientStock,
  missingText,
  recipeCreateSchema,
  type Ingredient,
} from './recipes';

const lot = (productId: number, state: ExpiryState, status: Lot['status'] = 'active') =>
  ({ id: 1, product: { id: productId }, state, status }) as Lot;
const milk = { id: 1, isStaple: false };
const salt = { id: 2, isStaple: true };

describe('ingredient availability', () => {
  it.each([
    ['ok', 'have'],
    ['soon', 'have'],
    ['today', 'have'],
    ['expired', 'missing'],
  ] as const)('a lot in state %s → %s', (state, status) => {
    expect(ingredientStock(milk, [lot(1, state)])).toMatchObject({ status, hasExpired: state === 'expired' });
  });

  it('without lots an ingredient is missing, but a staple is not', () => {
    expect(ingredientStock(milk, [lot(3, 'ok')]).status).toBe('missing');
    expect(ingredientStock(salt, []).status).toBe('staple');
    expect(ingredientStock(salt, [lot(2, 'expired')]).status).toBe('staple');
  });

  it('eaten lots do not count, and a usable lot is found next to an expired one', () => {
    expect(ingredientStock(milk, [lot(1, 'ok', 'eaten')]).status).toBe('missing');
    const stock = ingredientStock(milk, [lot(1, 'expired'), lot(1, 'soon')]);
    expect(stock).toMatchObject({ status: 'have', hasExpired: true });
    expect(stock.lots).toHaveLength(1);
  });
});

const ingredient = (name: string, status: Ingredient['status'], patch: Partial<Ingredient> = {}) =>
  ({ product: { name }, status, quantity: null, unit: 'pcs', isOptional: false, ...patch }) as Ingredient;

const pilaf = {
  title: 'Плов',
  ingredients: [
    ingredient('Рис', 'missing', { quantity: 0.3, unit: 'kg' }),
    ingredient('Курица', 'have'),
    ingredient('Соль', 'staple'),
    ingredient('Зира', 'missing'),
    ingredient('Барбарис', 'missing', { quantity: 1, unit: 'tbsp', isOptional: true }),
  ],
};

it('the summary counts only required ingredients', () => {
  expect(countIngredients(pilaf.ingredients)).toEqual({ have: 2, total: 4 });
});

it('missing ingredients as text', () => {
  expect(missingText(pilaf)).toBe('Купить для «Плов»:\n— Рис, 0,3 кг\n— Зира\n— Барбарис, 1 ст. л. (по желанию)');
});

it('recipes with fewer missing ingredients come first', () => {
  const tea = { title: 'Чай', ingredients: [ingredient('Чай', 'have')] };
  const omelette = { title: 'Омлет', ingredients: [ingredient('Яйца', 'have')] };
  expect([pilaf, tea, omelette].sort(compareRecipes).map((recipe) => recipe.title)).toEqual(['Омлет', 'Чай', 'Плов']);
});

it('stock is summed per unit', () => {
  const lots = [
    { quantity: 0.1, unit: 'l' },
    { quantity: 0.2, unit: 'l' },
    { quantity: 200, unit: 'ml' },
  ] as const;
  expect(formatStock(lots)).toBe('0,3 л + 200 мл');
});

it('a recipe needs a title, an ingredient and an http link', () => {
  const input = { title: 'Чай', ingredients: [{ product: { name: 'Чай' }, quantity: null, unit: 'tsp' }] };
  expect(recipeCreateSchema.safeParse(input).success).toBe(true);
  expect(recipeCreateSchema.safeParse({ ...input, ingredients: [] }).success).toBe(false);
  expect(recipeCreateSchema.safeParse({ ...input, sourceUrl: 'javascript:alert(1)' }).success).toBe(false);
  expect(recipeCreateSchema.safeParse({ ...input, sourceUrl: 'https://example.com/tea' }).success).toBe(true);
});
