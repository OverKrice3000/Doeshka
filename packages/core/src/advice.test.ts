import { describe, expect, it } from 'vitest';
import { adviseRecipes, missingShortText, rescuedText } from './advice';
import type { Ingredient } from './recipes';

interface Options {
  isOptional?: boolean;
  isStaple?: boolean;
}

/** days: сроки годных покупок, пусто — продукта нет. */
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

describe('что приготовить', () => {
  it('пример из раздела 6.3', () => {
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

  it('берётся самая срочная покупка, просрочка запаса считается за сегодня', () => {
    expect(adviseRecipes([recipe('А', [item('Молоко', [6, 1])])])[0]?.score).toBeCloseTo(0.5, 10);
    expect(adviseRecipes([recipe('А', [item('Молоко', [-2])])])[0]?.score).toBe(1);
  });

  it('срочное — это не больше 7 дней', () => {
    expect(titles([recipe('Семь', [item('Молоко', [7])]), recipe('Восемь', [item('Молоко', [8])])])).toEqual(['Семь']);
  });

  it('необязательное спасается, но на полноту не влияет, а «всегда есть» не учитывается', () => {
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

  it('без обязательных ингредиентов полнота равна 1', () => {
    expect(adviseRecipes([recipe('А', [item('Зелень', [1], { isOptional: true })])])[0]?.score).toBe(0.5);
  });

  it('при равенстве выше тот, где меньше не хватает, затем тот, что быстрее', () => {
    const whole = (title: string, minutes: number | null) => recipe(title, [item('Молоко', [1])], minutes);
    // 4 срочных при половине нужного: (0,5 + 0,5 + 0,5 + 0,5) × 0,25 = 0,5
    const half = recipe(
      'Половина',
      [...['А', 'Б', 'В', 'Г'].map((name) => item(name, [1])), ...['Д', 'Е', 'Ж', 'З'].map((name) => item(name, []))],
      1,
    );
    expect(titles([half, whole('Без времени', null), whole('Быстрый', 10)])).toEqual(['Быстрый', 'Без времени', 'Половина']);
  });

  it('советов не больше трёх, а рецепты без срочного не попадают', () => {
    const recipes = ['А', 'Б', 'В', 'Г'].map((title) => recipe(title, [item('Молоко', [1])]));
    expect(titles([recipe('Я', [item('Рис', FAR)]), ...recipes])).toEqual(['А', 'Б', 'В']);
  });
});
