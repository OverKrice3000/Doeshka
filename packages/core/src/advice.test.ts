import { describe, expect, it } from 'vitest';
import { adviseRecipes, missingShortText, rescuedText } from './advice';
import type { Ingredient } from './recipes';

interface Options {
  isOptional?: boolean;
  isStaple?: boolean;
}

/** days: use-by offsets of the usable lots; empty means the product is not in stock. */
const item = (name: string, days: number[], { isOptional = false, isStaple = false }: Options = {}) =>
  ({
    product: { name, isStaple },
    isOptional,
    lots: days.map((daysLeft) => ({ daysLeft })),
    status: days.length > 0 ? 'have' : isStaple ? 'staple' : 'missing',
  }) as Ingredient;
const recipe = (title: string, ingredients: Ingredient[], cookMinutes: number | null = null) => ({ title, ingredients, cookMinutes });
const titles = (recipes: ReturnType<typeof recipe>[]) => adviseRecipes(recipes).map((advice) => advice.recipe.title);
const FAR = [30];

describe('what to cook', () => {
  it('example from section 6.3', () => {
    const a = recipe('А', [
      item('Сметана', [2]),
      item('Курица', [1]),
      item('Лук', FAR),
      item('Морковь', FAR),
      item('Рис', []),
    ]);
    const b = recipe('Б', [item('Сметана', [2]), item('Мука', FAR)]);
    const [first, second] = adviseRecipes([b, a]);
    expect(first?.recipe.title).toBe('А');
    expect(first?.score).toBeCloseTo((0.5 + 1 / 3) * 0.64, 10);
    expect(second?.score).toBeCloseTo(1 / 3, 10);
    expect(rescuedText(first!)).toBe('спасёт: курица, сметана');
    expect(missingShortText(first!.missing)).toBe('не хватает: рис');
    expect(missingShortText(second!.missing)).toBe('всё есть');
  });

  it('uses the most urgent lot and counts a passed use-by date as today', () => {
    expect(adviseRecipes([recipe('А', [item('Молоко', [6, 1])])])[0]?.score).toBeCloseTo(0.5, 10);
    expect(adviseRecipes([recipe('А', [item('Молоко', [-2])])])[0]?.score).toBe(1);
  });

  it('urgent means 7 days or less', () => {
    expect(titles([recipe('Семь', [item('Молоко', [7])]), recipe('Восемь', [item('Молоко', [8])])])).toEqual(['Семь']);
  });

  it('an optional ingredient is rescued but does not affect coverage, and a staple is ignored', () => {
    const [advice] = adviseRecipes([
      recipe('А', [
        item('Паста', FAR),
        item('Укроп', [0], { isOptional: true }),
        item('Сыр', [], { isOptional: true }),
        item('Масло', [1], { isStaple: true }),
        item('Соль', [], { isStaple: true }),
      ]),
    ]);
    expect(advice?.score).toBe(1);
    expect(advice?.rescued.map((ingredient) => ingredient.product.name)).toEqual(['Укроп']);
    expect(advice?.missing).toEqual([]);
  });

  it('coverage is 1 without required ingredients', () => {
    expect(adviseRecipes([recipe('А', [item('Зелень', [1], { isOptional: true })])])[0]?.score).toBe(0.5);
  });

  it('ties go to the recipe with fewer missing ingredients, then to the faster one', () => {
    const whole = (title: string, minutes: number | null) => recipe(title, [item('Молоко', [1])], minutes);
    // 4 urgent with half of the ingredients in stock: (0.5 + 0.5 + 0.5 + 0.5) × 0.25 = 0.5
    const half = recipe(
      'Половина',
      [...['А', 'Б', 'В', 'Г'].map((name) => item(name, [1])), ...['Д', 'Е', 'Ж', 'З'].map((name) => item(name, []))],
      1,
    );
    expect(titles([half, whole('Без времени', null), whole('Быстрый', 10)])).toEqual(['Быстрый', 'Без времени', 'Половина']);
  });

  it('gives at most three suggestions and skips recipes with nothing urgent', () => {
    const recipes = ['А', 'Б', 'В', 'Г'].map((title) => recipe(title, [item('Молоко', [1])]));
    expect(titles([recipe('Я', [item('Рис', FAR)]), ...recipes])).toEqual(['А', 'Б', 'В']);
  });
});
