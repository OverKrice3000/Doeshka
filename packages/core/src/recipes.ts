import { z } from 'zod';
import { isoDateSchema } from './dates';
import { lotSchema, type Lot } from './lots';
import { productRefSchema, productSchema, UNIT_LABELS, UNITS, type Product } from './products';
import { formatNumber } from './text';

/** Spoons are used in recipes, not for purchases. */
export const RECIPE_UNITS = [...UNITS, 'tbsp', 'tsp'] as const;
export type RecipeUnit = (typeof RECIPE_UNITS)[number];
export const RECIPE_UNIT_LABELS: Record<RecipeUnit, string> = { ...UNIT_LABELS, tbsp: 'ст. л.', tsp: 'ч. л.' };

const ingredientFields = {
  /** null means "to taste". */
  quantity: z
    .number('Введите количество числом')
    .positive('Количество должно быть больше нуля')
    .max(100_000, 'Слишком большое количество')
    .nullable(),
  unit: z.enum(RECIPE_UNITS),
  isOptional: z.boolean(),
};

const ingredientInputSchema = z.object({
  ...ingredientFields,
  isOptional: ingredientFields.isOptional.default(false),
  /** A catalog product or a new one. */
  product: productRefSchema,
});
export type IngredientInput = z.input<typeof ingredientInputSchema>;

const recipeFields = {
  title: z.string().trim().min(1, 'Введите название').max(120, 'Название длиннее 120 символов'),
  instructions: z.string().trim().max(20_000, 'Текст длиннее 20 000 символов'),
  servings: z.number('Введите число порций').int('Нужно целое число').min(1, 'Не меньше 1').max(100, 'Не больше 100').nullable(),
  cookMinutes: z
    .number('Введите число минут')
    .int('Нужно целое число')
    .min(1, 'Не меньше 1')
    .max(10_000, 'Не больше 10 000')
    .nullable(),
  sourceUrl: z.url({ protocol: /^https?$/, error: 'Неверная ссылка' }).max(2_000, 'Слишком длинная ссылка').nullable(),
};
const ingredientsInputSchema = z
  .array(ingredientInputSchema)
  .min(1, 'Добавьте хотя бы один ингредиент')
  .max(100, 'Не больше 100 ингредиентов');

export const recipeCreateSchema = z.object({
  title: recipeFields.title,
  instructions: recipeFields.instructions.default(''),
  servings: recipeFields.servings.default(null),
  cookMinutes: recipeFields.cookMinutes.default(null),
  sourceUrl: recipeFields.sourceUrl.default(null),
  ingredients: ingredientsInputSchema,
});
export type RecipeCreate = z.input<typeof recipeCreateSchema>;

/** The ingredient list is replaced as a whole. */
export const recipePatchSchema = z.object({ ...recipeFields, ingredients: ingredientsInputSchema }).partial();
export type RecipePatch = z.input<typeof recipePatchSchema>;

export const INGREDIENT_STATUSES = ['have', 'staple', 'missing'] as const;

const ingredientSchema = z.object({
  ...ingredientFields,
  product: productSchema,
  status: z.enum(INGREDIENT_STATUSES),
  /** Usable lots of this product, most urgent first. */
  lots: z.array(lotSchema),
  /** The stock also has an expired lot. */
  hasExpired: z.boolean(),
});
export type Ingredient = z.infer<typeof ingredientSchema>;

export const recipeSchema = z.object({ id: z.number().int(), ...recipeFields, ingredients: z.array(ingredientSchema) });
export type Recipe = z.infer<typeof recipeSchema>;

export const recipeListSchema = z.object({ today: isoDateSchema, items: z.array(recipeSchema) });
export type RecipeList = z.infer<typeof recipeListSchema>;

/** Plan, section 6.2. The amount does not affect the status: comparing "needed" with "in stock" is up to the user. */
export function ingredientStock(
  product: Pick<Product, 'id' | 'isStaple'>,
  activeLots: readonly Lot[],
): Pick<Ingredient, 'status' | 'lots' | 'hasExpired'> {
  const own = activeLots.filter((lot) => lot.product.id === product.id && lot.status === 'active');
  const lots = own.filter((lot) => lot.state !== 'expired');
  return {
    status: lots.length > 0 ? 'have' : product.isStaple ? 'staple' : 'missing',
    lots,
    hasExpired: lots.length < own.length,
  };
}

type Countable = Pick<Ingredient, 'status' | 'isOptional'>;

/** The "4 of 5 in stock" summary. Optional ingredients do not count. */
export function countIngredients(ingredients: readonly Countable[]): { have: number; total: number } {
  const required = ingredients.filter((ingredient) => !ingredient.isOptional);
  return { have: required.filter((ingredient) => ingredient.status !== 'missing').length, total: required.length };
}

/** Fewest missing ingredients first, then alphabetically. */
export function compareRecipes(a: Pick<Recipe, 'title' | 'ingredients'>, b: Pick<Recipe, 'title' | 'ingredients'>): number {
  const missing = (recipe: Pick<Recipe, 'ingredients'>) => {
    const { have, total } = countIngredients(recipe.ingredients);
    return total - have;
  };
  return missing(a) - missing(b) || a.title.localeCompare(b.title, 'ru');
}

/** "200 г", or null if there is no amount. */
export const formatAmount = (quantity: number | null, unit: RecipeUnit): string | null =>
  quantity === null ? null : `${formatNumber(quantity)} ${RECIPE_UNIT_LABELS[unit]}`;

/** Total in stock: "1 л + 200 мл". Different units are not converted. */
export function formatStock(lots: readonly Pick<Lot, 'quantity' | 'unit'>[]): string {
  const totals = new Map<RecipeUnit, number>();
  for (const { quantity, unit } of lots) totals.set(unit, (totals.get(unit) ?? 0) + quantity);
  return [...totals].map(([unit, quantity]) => formatAmount(quantity, unit)).join(' + ');
}

/** Missing ingredients as text for a chat or notes. */
export function missingText(recipe: Pick<Recipe, 'title' | 'ingredients'>): string {
  const lines = recipe.ingredients
    .filter((ingredient) => ingredient.status === 'missing')
    .map(({ product, quantity, unit, isOptional }) => {
      const text = [product.name, formatAmount(quantity, unit)].filter(Boolean).join(', ');
      return `— ${text}${isOptional ? ' (по желанию)' : ''}`;
    });
  return [`Купить для «${recipe.title}»:`, ...lines].join('\n');
}
