import type { Ingredient, Recipe } from './recipes';

/** How many suggestions to show. */
export const ADVICE_COUNT = 3;
const URGENT_DAYS = 7;

type AdviceRecipe = Pick<Recipe, 'title' | 'cookMinutes' | 'ingredients'>;

export interface Advice<T> {
  recipe: T;
  score: number;
  /** What expires soon and would be used up, most urgent first. */
  rescued: Ingredient[];
  /** Required ingredients that are missing. */
  missing: Ingredient[];
}

/** Days until the nearest use-by date. null: not in stock or no need to rescue it. */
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

/** Plan, section 6.3: what to cook to rescue food. */
export function adviseRecipes<T extends AdviceRecipe>(recipes: readonly T[]): Advice<T>[] {
  return recipes
    .map(advise)
    .filter((advice) => advice.score > 0)
    .sort(
      (a, b) =>
        // A sum of fractions depends on the order of its terms, so nearly equal counts as equal.
        (Math.abs(a.score - b.score) > 1e-9 ? b.score - a.score : 0) ||
        a.missing.length - b.missing.length ||
        (a.recipe.cookMinutes ?? Number.MAX_SAFE_INTEGER) - (b.recipe.cookMinutes ?? Number.MAX_SAFE_INTEGER) ||
        a.recipe.title.localeCompare(b.recipe.title, 'ru'),
    )
    .slice(0, ADVICE_COUNT);
}

/** Names go after a colon: the app cannot decline arbitrary Russian words. */
export const listNames = (ingredients: readonly { product: { name: string } }[]): string =>
  ingredients.map(({ product }) => product.name.toLowerCase()).join(', ');

export const rescuedText = ({ rescued }: Pick<Advice<unknown>, 'rescued'>): string => `спасёт: ${listNames(rescued)}`;
export const missingShortText = (missing: Advice<unknown>['missing']): string =>
  missing.length > 0 ? `не хватает: ${listNames(missing)}` : 'всё есть';
