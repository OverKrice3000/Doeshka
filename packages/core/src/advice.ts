import type { Ingredient, Recipe } from './recipes';

/** Сколько советов показывать. */
export const ADVICE_COUNT = 3;
const URGENT_DAYS = 7;

type AdviceRecipe = Pick<Recipe, 'title' | 'cookMinutes' | 'ingredients'>;

export interface Advice<T> {
  recipe: T;
  score: number;
  /** Что скоро закончится и пойдёт в дело, самое срочное — первым. */
  rescued: Ingredient[];
  /** Чего не хватает из обязательного. */
  missing: Ingredient[];
}

/** Дней до самого близкого «съесть до». null — продукта нет или спасать его не нужно. */
function daysLeft({ product, lots }: Ingredient): number | null {
  if (product.isStaple || lots.length === 0) return null;
  const days = Math.min(...lots.map((lot) => lot.daysLeft));
  return days <= URGENT_DAYS ? Math.max(days, 0) : null;
}

function advise<T extends AdviceRecipe>(recipe: T): Advice<T> {
  const urgent = recipe.ingredients
    .map((ingredient) => ({ ingredient, days: daysLeft(ingredient) }))
    .filter((item): item is { ingredient: Ingredient; days: number } => item.days !== null)
    .sort((a, b) => a.days - b.days);
  const needed = recipe.ingredients.filter(({ isOptional, product }) => !isOptional && !product.isStaple);
  const missing = needed.filter((ingredient) => ingredient.status === 'missing');
  const coverage = needed.length === 0 ? 1 : (needed.length - missing.length) / needed.length;
  const urgency = urgent.reduce((sum, { days }) => sum + 1 / (1 + days), 0);
  return { recipe, score: urgency * coverage ** 2, rescued: urgent.map((item) => item.ingredient), missing };
}

/** Раздел 6.3 плана: что приготовить, чтобы спасти продукты. */
export function adviseRecipes<T extends AdviceRecipe>(recipes: readonly T[]): Advice<T>[] {
  return recipes
    .map(advise)
    .filter((advice) => advice.score > 0)
    .sort(
      (a, b) =>
        // Сумма дробей зависит от порядка слагаемых, поэтому почти равное считается равным.
        (Math.abs(a.score - b.score) > 1e-9 ? b.score - a.score : 0) ||
        a.missing.length - b.missing.length ||
        (a.recipe.cookMinutes ?? Number.MAX_SAFE_INTEGER) - (b.recipe.cookMinutes ?? Number.MAX_SAFE_INTEGER) ||
        a.recipe.title.localeCompare(b.recipe.title, 'ru'),
    )
    .slice(0, ADVICE_COUNT);
}

/** Названия стоят после двоеточия: склонять произвольные слова приложение не умеет. */
export const listNames = (ingredients: readonly { product: { name: string } }[]): string =>
  ingredients.map(({ product }) => product.name.toLowerCase()).join(', ');

export const rescuedText = ({ rescued }: Pick<Advice<unknown>, 'rescued'>): string => `спасёт: ${listNames(rescued)}`;
export const missingShortText = (missing: Advice<unknown>['missing']): string =>
  missing.length > 0 ? `не хватает: ${listNames(missing)}` : 'всё есть';
