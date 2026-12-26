import {
  normalizeName,
  productCreateSchema,
  suggestProducts,
  type Product,
  type ProductCreate,
  type ProductPatch,
  type ProductRef,
  type ProductSuggest,
} from '@doeshka/core';
import { and, count, eq, ne } from 'drizzle-orm';
import type { Orm } from '../db/index';
import { lots, products, recipeIngredients, recipes } from '../db/schema';
import { ServiceError } from './errors';

type ProductRow = typeof products.$inferSelect;

export function toProduct({ nameNormalized, ...product }: ProductRow): Product {
  return product;
}

export const listProducts = (orm: Orm): Product[] =>
  orm
    .select()
    .from(products)
    .all()
    .sort((a, b) => a.nameNormalized.localeCompare(b.nameNormalized, 'ru'))
    .map(toProduct);

export function suggest(orm: Orm, query: string): ProductSuggest {
  const { items, canCreate } = suggestProducts(orm.select().from(products).all(), query);
  return { items: items.map(toProduct), canCreate };
}

export function findProduct(orm: Orm, id: number): ProductRow {
  const row = orm.select().from(products).where(eq(products.id, id)).get();
  if (!row) throw new ServiceError('not_found', 'Продукт не найден');
  return row;
}

export const findProductByName = (orm: Orm, name: string): ProductRow | undefined =>
  orm.select().from(products).where(eq(products.nameNormalized, normalizeName(name))).get();

export function createProduct(orm: Orm, input: ProductCreate): ProductRow {
  const values = productCreateSchema.parse(input);
  assertNameIsFree(orm, values.name);
  return orm
    .insert(products)
    .values({ ...values, nameNormalized: normalizeName(values.name) })
    .returning()
    .get();
}

/** Resolves a product reference. Creates the product if it is not in the catalog. */
export const resolveProduct = (
  orm: Orm,
  ref: ProductRef,
  defaults: Pick<ProductCreate, 'defaultUnit' | 'defaultPlace' | 'defaultShelfDays'>,
): ProductRow =>
  'id' in ref ? findProduct(orm, ref.id) : (findProductByName(orm, ref.name) ?? createProduct(orm, { ...ref, ...defaults }));

export function updateProduct(orm: Orm, id: number, patch: ProductPatch): Product {
  return orm.transaction((tx) => {
    const current = findProduct(tx, id);
    if (patch.name !== undefined) assertNameIsFree(tx, patch.name, id);
    if (Object.keys(patch).length === 0) return toProduct(current);
    const row = tx
      .update(products)
      .set({ ...patch, ...(patch.name !== undefined && { nameNormalized: normalizeName(patch.name) }) })
      .where(eq(products.id, id))
      .returning()
      .get();
    return toProduct(row);
  });
}

export function deleteProduct(orm: Orm, id: number): void {
  orm.transaction((tx) => {
    findProduct(tx, id);
    const used = tx.select({ count: count() }).from(lots).where(eq(lots.productId, id)).get();
    if (used?.count) throw new ServiceError('conflict', 'Продукт нельзя удалить: он есть в покупках, в том числе прошлых');
    const recipe = tx
      .select({ title: recipes.title })
      .from(recipeIngredients)
      .innerJoin(recipes, eq(recipeIngredients.recipeId, recipes.id))
      .where(eq(recipeIngredients.productId, id))
      .get();
    if (recipe) throw new ServiceError('conflict', `Продукт нельзя удалить: он есть в рецепте «${recipe.title}»`);
    tx.delete(products).where(eq(products.id, id)).run();
  });
}

function assertNameIsFree(orm: Orm, name: string, exceptId = 0): void {
  const taken = orm
    .select({ name: products.name })
    .from(products)
    .where(and(eq(products.nameNormalized, normalizeName(name)), ne(products.id, exceptId)))
    .get();
  if (taken) throw new ServiceError('conflict', `Продукт «${taken.name}» уже есть`);
}
