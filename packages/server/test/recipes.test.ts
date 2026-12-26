import type { ApiError, Lot, LotCreate, Product, Recipe, RecipeCreate } from '@doeshka/core';
import { countIngredients, missingText } from '@doeshka/core';
import { describe, expect, it } from 'vitest';
import { setup } from './helpers';

// It is 2026-12-26, 16:00 in Yerevan.
type Api = Awaited<ReturnType<typeof setup>>;

const pancakes = {
  title: 'Блины',
  instructions: 'Смешать и жарить.',
  servings: 4,
  cookMinutes: 40,
  ingredients: [
    { product: { name: 'Молоко', category: 'dairy' }, quantity: 500, unit: 'ml' },
    { product: { name: 'Мука', category: 'grocery' }, quantity: 0.2, unit: 'kg' },
    { product: { name: 'Соль' }, quantity: null, unit: 'pcs' },
    { product: { name: 'Варенье' }, quantity: 2, unit: 'tbsp', isOptional: true },
  ],
} satisfies RecipeCreate;

const create = async ({ call }: Api, patch: Partial<RecipeCreate> = {}) =>
  (await call<Recipe>('POST', '/recipes', { ...pancakes, ...patch })).body;
const list = async ({ call }: Api) => (await call<{ items: Recipe[] }>('GET', '/recipes')).body.items;
const buy = async ({ call }: Api, name: string, patch: Partial<LotCreate> = {}) =>
  (
    await call<Lot>('POST', '/lots', {
      product: { name },
      quantity: 1,
      unit: 'l',
      place: 'pantry',
      purchasedOn: '2026-12-20',
      expiresOn: '2026-12-30',
      ...patch,
    })
  ).body;
const statuses = (recipe?: Recipe) => recipe?.ingredients.map((item) => [item.product.name, item.status]);

describe('recipes', () => {
  it('are created together with new products and keep the order', async () => {
    const api = await setup();
    const { status, body } = await api.call<Recipe>('POST', '/recipes', pancakes);
    expect(status).toBe(201);
    expect(body).toMatchObject({ title: 'Блины', servings: 4, cookMinutes: 40, sourceUrl: null });
    expect(body.ingredients.map(({ product, quantity, unit, isOptional }) => [product.name, quantity, unit, isOptional])).toEqual([
      ['Молоко', 500, 'ml', false],
      ['Мука', 0.2, 'kg', false],
      ['Соль', null, 'pcs', false],
      ['Варенье', 2, 'tbsp', true],
    ]);
    const { items } = (await api.call<{ items: Product[] }>('GET', '/products')).body;
    // Spoons are not used for purchases, so the jam keeps the default unit.
    expect(items.find((item) => item.name === 'Варенье')?.defaultUnit).toBe('pcs');
    expect((await api.call<Recipe>('GET', `/recipes/${body.id}`)).body).toEqual(body);
  });

  it('availability: purchased is in stock, expired and eaten are not, staples are never missing', async () => {
    const api = await setup();
    const recipe = await create(api);
    expect(countIngredients(recipe.ingredients)).toEqual({ have: 0, total: 3 });

    await buy(api, 'Молоко', { expiresOn: '2026-12-25' });
    const flour = await buy(api, 'Мука');
    const salt = recipe.ingredients[2]!.product;
    await api.call('PATCH', `/products/${salt.id}`, { isStaple: true });
    let [current] = await list(api);
    expect(statuses(current)).toEqual([
      ['Молоко', 'missing'],
      ['Мука', 'have'],
      ['Соль', 'staple'],
      ['Варенье', 'missing'],
    ]);
    expect(current?.ingredients[0]).toMatchObject({ hasExpired: true, lots: [] });
    expect(missingText(current!)).toBe('Купить для «Блины»:\n— Молоко, 500 мл\n— Варенье, 2 ст. л. (по желанию)');

    await buy(api, 'молоко');
    await api.call('POST', `/lots/${flour.id}/close`, { status: 'eaten' });
    [current] = await list(api);
    expect(statuses(current)?.slice(0, 2)).toEqual([
      ['Молоко', 'have'],
      ['Мука', 'missing'],
    ]);
  });

  it('an update changes only the given fields, the ingredient list is replaced as a whole', async () => {
    const api = await setup();
    const { id, ingredients } = await create(api);
    const renamed = (await api.call<Recipe>('PATCH', `/recipes/${id}`, { title: 'Блинчики', cookMinutes: null })).body;
    expect(renamed).toMatchObject({ title: 'Блинчики', cookMinutes: null, servings: 4, instructions: 'Смешать и жарить.' });
    expect(renamed.ingredients).toHaveLength(4);
    const flour = ingredients[1]!.product;
    const updated = (
      await api.call<Recipe>('PATCH', `/recipes/${id}`, {
        ingredients: [
          { product: { id: flour.id }, quantity: 300, unit: 'g' },
          { product: { name: 'Вода' }, quantity: 1, unit: 'l' },
        ],
      })
    ).body;
    expect(statuses(updated)?.map(([name]) => name)).toEqual(['Мука', 'Вода']);
  });

  it('an error in the ingredients leaves no traces', async () => {
    const api = await setup();
    const ingredient = { product: { name: 'Рис' }, quantity: 1, unit: 'kg' };
    const { status, body } = await api.call<ApiError>('POST', '/recipes', {
      ...pancakes,
      ingredients: [ingredient, { ...ingredient, product: { name: ' рис ' } }],
    });
    expect(status).toBe(400);
    expect(body.error.message).toBe('«Рис» указан дважды');
    expect(await list(api)).toEqual([]);
    expect((await api.call<{ items: Product[] }>('GET', '/products')).body.items).toEqual([]);
  });

  it('a product used in a recipe cannot be deleted while the recipe exists', async () => {
    const api = await setup();
    const { id, ingredients } = await create(api);
    const path = `/products/${ingredients[1]!.product.id}`;
    const refused = await api.call<ApiError>('DELETE', path);
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toContain('в рецепте «Блины»');
    expect((await api.call('DELETE', `/recipes/${id}`)).status).toBe(204);
    expect((await api.call('DELETE', path)).status).toBe(204);
    expect((await api.call('GET', `/recipes/${id}`)).status).toBe(404);
    expect((await api.call('DELETE', `/recipes/${id}`)).status).toBe(404);
  });

  it('the first purchase of a product from a recipe sets its place, unit and shelf life, the second does not', async () => {
    const api = await setup();
    await create(api);
    await buy(api, 'Молоко');
    const second = await buy(api, 'Молоко', { place: 'freezer', unit: 'pack' });
    expect(second.product).toMatchObject({
      category: 'dairy',
      defaultPlace: 'pantry',
      defaultUnit: 'l',
      defaultShelfDays: 10,
    });
  });
});
