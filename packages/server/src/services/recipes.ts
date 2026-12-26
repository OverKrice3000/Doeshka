import {
  compareRecipes,
  ingredientStock,
  type Lot,
  type Recipe,
  type recipeCreateSchema,
  type RecipeList,
  type recipePatchSchema,
} from '@doeshka/core';
import { asc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Orm } from '../db/index';
import { products, recipeIngredients, recipes } from '../db/schema';
import { ServiceError } from './errors';
import { listLots } from './lots';
import { resolveProduct, toProduct } from './products';

type RecipeInput = z.output<typeof recipeCreateSchema>;
type RecipeRow = typeof recipes.$inferSelect;

function toRecipe(orm: Orm, row: RecipeRow, activeLots: Lot[]): Recipe {
  const ingredients = orm
    .select()
    .from(recipeIngredients)
    .innerJoin(products, eq(recipeIngredients.productId, products.id))
    .where(eq(recipeIngredients.recipeId, row.id))
    .orderBy(asc(recipeIngredients.position))
    .all()
    .map(({ recipe_ingredients: { quantity, unit, isOptional }, products: product }) => ({
      quantity,
      unit,
      isOptional,
      product: toProduct(product),
      ...ingredientStock(product, activeLots),
    }));
  return { ...row, ingredients };
}

function findRecipe(orm: Orm, id: number): RecipeRow {
  const row = orm.select().from(recipes).where(eq(recipes.id, id)).get();
  if (!row) throw new ServiceError('not_found', 'Рецепт не найден');
  return row;
}

export const getRecipe = (orm: Orm, id: number, now: Date): Recipe =>
  toRecipe(orm, findRecipe(orm, id), listLots(orm, now).items);

/** All recipes with ingredient availability. */
export function listRecipes(orm: Orm, now: Date): RecipeList {
  const { today, items: activeLots } = listLots(orm, now);
  const items = orm
    .select()
    .from(recipes)
    .all()
    .map((row) => toRecipe(orm, row, activeLots))
    .sort(compareRecipes);
  return { today, items };
}

function replaceIngredients(orm: Orm, recipeId: number, ingredients: RecipeInput['ingredients']): void {
  orm.delete(recipeIngredients).where(eq(recipeIngredients.recipeId, recipeId)).run();
  const used = new Set<number>();
  ingredients.forEach(({ product: ref, quantity, unit, isOptional }, position) => {
    const product = resolveProduct(orm, ref, unit === 'tbsp' || unit === 'tsp' ? {} : { defaultUnit: unit });
    if (used.has(product.id)) throw new ServiceError('bad_request', `«${product.name}» указан дважды`);
    used.add(product.id);
    orm.insert(recipeIngredients).values({ recipeId, productId: product.id, quantity, unit, isOptional, position }).run();
  });
}

export function createRecipe(orm: Orm, { ingredients, ...fields }: RecipeInput, now: Date): Recipe {
  return orm.transaction((tx) => {
    const { id } = tx.insert(recipes).values(fields).returning({ id: recipes.id }).get();
    replaceIngredients(tx, id, ingredients);
    return getRecipe(tx, id, now);
  });
}

export function updateRecipe(
  orm: Orm,
  id: number,
  { ingredients, ...fields }: z.output<typeof recipePatchSchema>,
  now: Date,
): Recipe {
  return orm.transaction((tx) => {
    findRecipe(tx, id);
    if (Object.keys(fields).length > 0) tx.update(recipes).set(fields).where(eq(recipes.id, id)).run();
    if (ingredients) replaceIngredients(tx, id, ingredients);
    return getRecipe(tx, id, now);
  });
}

export function deleteRecipe(orm: Orm, id: number): void {
  orm.transaction((tx) => {
    findRecipe(tx, id);
    tx.delete(recipes).where(eq(recipes.id, id)).run();
  });
}
