import type { ApiError, Lot, LotCreate, LotList, Product, ProductSuggest, Settings } from '@doeshka/core';
import { describe, expect, it } from 'vitest';
import { setup } from './helpers';

// It is 2026-12-26, 16:00 in Yerevan.
const milk = {
  product: { name: 'Молоко', category: 'dairy' },
  note: '3,2%',
  quantity: 1,
  unit: 'l',
  place: 'fridge',
  purchasedOn: '2026-12-26',
  expiresOn: '2027-01-05',
} satisfies LotCreate;

type Api = Awaited<ReturnType<typeof setup>>;
const addMilk = async ({ call }: Api, patch: Partial<LotCreate> = {}) =>
  (await call<Lot>('POST', '/lots', { ...milk, ...patch })).body;

describe('lots', () => {
  it('typing "мол" the second time suggests "Молоко" and fills in the expiry date', async () => {
    const api = await setup();
    await addMilk(api);
    const { body } = await api.call<ProductSuggest>('GET', `/products/suggest?q=${encodeURIComponent('мол')}`);
    expect(body).toMatchObject({
      canCreate: true,
      items: [
        { name: 'Молоко', category: 'dairy', defaultUnit: 'l', defaultPlace: 'fridge', defaultShelfDays: 10, useCount: 1 },
      ],
    });
  });

  it('is created with computed dates', async () => {
    const api = await setup();
    const response = await api.call<Lot>('POST', '/lots', milk);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      status: 'active',
      note: '3,2%',
      openedOn: null,
      useBy: '2027-01-04',
      hardExpiry: '2027-01-05',
      daysLeft: 9,
      state: 'ok',
    });
  });

  it('the same name in a different case or with ё does not create a second product', async () => {
    const api = await setup();
    const first = await addMilk(api, { product: { name: 'Сгущёнка' } });
    const second = await addMilk(api, { product: { name: ' сгущенка ' }, expiresOn: '2027-06-01' });
    expect(second.product.id).toBe(first.product.id);
    // The usual shelf life stays from the first purchase.
    expect(second.product).toMatchObject({ useCount: 2, defaultShelfDays: 10 });
    expect((await api.call<LotList>('GET', '/lots')).body.items).toHaveLength(2);
  });

  it('a product without a usual shelf life learns it from the first purchase', async () => {
    const api = await setup();
    const { body: product } = await api.call<Product>('POST', '/products', { name: 'Кефир' });
    expect(product.defaultShelfDays).toBeNull();
    expect((await addMilk(api, { product: { id: product.id } })).product.defaultShelfDays).toBe(10);
  });

  it('the list is sorted by urgency and contains today\'s date', async () => {
    const api = await setup();
    await addMilk(api, { product: { name: 'Рис' }, expiresOn: '2027-12-01' });
    await addMilk(api, { product: { name: 'Курица' }, expiresOn: '2026-12-28' });
    const { body } = await api.call<LotList>('GET', '/lots');
    expect(body.today).toBe('2026-12-26');
    expect(body.items.map((lot) => [lot.product.name, lot.state])).toEqual([['Курица', 'soon'], ['Рис', 'ok']]);
  });

  it('the state changes over time, days are counted in Yerevan time', async () => {
    const api = await setup();
    await addMilk(api, { expiresOn: '2026-12-28' }); // use by the 27th
    const stateAt = async (time: string) => {
      api.clock.now = new Date(time);
      return (await api.call<LotList>('GET', '/lots')).body.items[0]?.state;
    };
    expect(await stateAt('2026-12-26T19:59:00Z')).toBe('soon');
    expect(await stateAt('2026-12-26T20:01:00Z')).toBe('today');
    expect(await stateAt('2026-12-28T19:59:00Z')).toBe('today');
    expect(await stateAt('2026-12-28T20:01:00Z')).toBe('expired');
  });

  it('opening shortens the date, opening again does not move it, undo restores it', async () => {
    const api = await setup();
    const lot = await addMilk(api);
    await api.call('PATCH', `/products/${lot.product.id}`, { afterOpenDays: 3 });
    const opened = await api.call<Lot>('POST', `/lots/${lot.id}/open`);
    expect(opened.body).toMatchObject({ openedOn: '2026-12-26', useBy: '2026-12-29', hardExpiry: '2026-12-29' });
    api.clock.now = new Date('2026-12-28T12:00:00Z');
    expect((await api.call<Lot>('POST', `/lots/${lot.id}/open`)).body.openedOn).toBe('2026-12-26');
    expect((await api.call<Lot>('PATCH', `/lots/${lot.id}`, { openedOn: null })).body.useBy).toBe('2027-01-04');
  });

  it('closing and restoring are idempotent, the first closing wins', async () => {
    const api = await setup();
    const { id } = await addMilk(api);
    const post = async (action: string, payload?: object) => {
      const { status, body } = await api.call<Lot>('POST', `/lots/${id}/${action}`, payload);
      return [status, body.status];
    };
    expect(await post('close', { status: 'eaten' })).toEqual([200, 'eaten']);
    expect(await post('close', { status: 'eaten' })).toEqual([200, 'eaten']);
    expect(await post('close', { status: 'discarded' })).toEqual([200, 'eaten']);
    expect((await api.call<LotList>('GET', '/lots')).body.items).toEqual([]);
    expect(await post('restore')).toEqual([200, 'active']);
    expect(await post('restore')).toEqual([200, 'active']);
    expect((await api.call<LotList>('GET', '/lots')).body.items).toHaveLength(1);
  });

  it('PATCH changes only the given fields', async () => {
    const api = await setup();
    const lot = await addMilk(api);
    const { body } = await api.call<Lot>('PATCH', `/lots/${lot.id}`, { place: 'freezer' });
    expect(body).toEqual({ ...lot, place: 'freezer' });
  });

  it.each([
    ['expiry before purchase', { expiresOn: '2026-12-01' }, 'Срок годности раньше даты покупки'],
    ['zero', { quantity: 0 }, 'Количество должно быть больше нуля'],
    ['nonexistent date', { expiresOn: '2027-02-30' }, 'Неверная дата'],
    ['empty name', { product: { name: ' ' } }, null],
  ])('rejects: %s', async (_name, patch, message) => {
    const { call } = await setup();
    const { status, body } = await call<ApiError>('POST', '/lots', { ...milk, ...patch });
    expect(status).toBe(400);
    expect(body.error.code).toBe('bad_request');
    if (message) expect(body.error.message).toBe(message);
    expect((await call<{ items: Product[] }>('GET', '/products')).body.items).toEqual([]);
  });

  it('PATCH checks dates together with the stored ones', async () => {
    const api = await setup();
    const { id } = await addMilk(api);
    expect((await api.call('PATCH', `/lots/${id}`, { expiresOn: '2026-12-20' })).status).toBe(400);
    expect((await api.call('PATCH', `/lots/${id}`, { openedOn: '2026-12-20' })).status).toBe(400);
    expect((await api.call('PATCH', `/lots/${id}`, { purchasedOn: '2027-02-01' })).status).toBe(400);
  });

  it('a missing lot or product gives 404', async () => {
    const { call } = await setup();
    expect((await call('PATCH', '/lots/99', { note: 'x' })).status).toBe(404);
    expect((await call('POST', '/lots/99/close', { status: 'eaten' })).status).toBe(404);
    expect((await call('POST', '/lots/99/restore')).status).toBe(404);
    expect((await call('POST', '/lots', { ...milk, product: { id: 99 } })).status).toBe(404);
    expect((await call('PATCH', '/lots/abc', {})).status).toBe(400);
  });
});

describe('catalog', () => {
  it('a name is unique ignoring case and ё, a product can keep its own name', async () => {
    const { call } = await setup();
    const { body: tea } = await call<Product>('POST', '/products', { name: 'Чай зелёный' });
    await call('POST', '/products', { name: 'Кофе' });
    const duplicate = await call<ApiError>('POST', '/products', { name: 'чай ЗЕЛЕНЫЙ' });
    expect(duplicate).toMatchObject({ status: 409, body: { error: { code: 'conflict', message: 'Продукт «Чай зелёный» уже есть' } } });
    expect((await call('PATCH', `/products/${tea.id}`, { name: 'кофе' })).status).toBe(409);
    expect((await call('PATCH', `/products/${tea.id}`, { name: 'Чай Зеленый' })).status).toBe(200);
  });

  it('PATCH does not reset the other fields', async () => {
    const { call } = await setup();
    const { body: product } = await call<Product>('POST', '/products', { name: 'Соль', isStaple: true, bufferDays: 0 });
    const { body } = await call<Product>('PATCH', `/products/${product.id}`, { category: 'grocery' });
    expect(body).toEqual({ ...product, category: 'grocery' });
  });

  it('a product in use cannot be deleted, even if the lot is closed', async () => {
    const api = await setup();
    const lot = await addMilk(api);
    await api.call('POST', `/lots/${lot.id}/close`, { status: 'eaten' });
    expect((await api.call('DELETE', `/products/${lot.product.id}`)).status).toBe(409);
    const { body: unused } = await api.call<Product>('POST', '/products', { name: 'Лишний' });
    expect((await api.call('DELETE', `/products/${unused.id}`)).status).toBe(204);
    expect((await api.call('DELETE', `/products/${unused.id}`)).status).toBe(404);
  });

  it('is not available without authorization', async () => {
    const { get } = await setup();
    expect((await get('/api/products')).statusCode).toBe(401);
    expect((await get('/api/lots')).statusCode).toBe(401);
  });
});

describe('settings', () => {
  it('are updated partially and affect expiry dates immediately', async () => {
    const api = await setup();
    const milk = await addMilk(api);
    const { status, body } = await api.call<Settings>('PATCH', '/settings', { digestTime: '08:30', bufferMinDays: 3 });
    expect(status).toBe(200);
    expect(body).toMatchObject({ digestTime: '08:30', bufferMinDays: 3, timezone: 'Asia/Yerevan' });
    expect((await api.call<Settings>('GET', '/settings')).body).toEqual(body);
    const { items } = (await api.call<LotList>('GET', '/lots')).body;
    expect(items.find((lot) => lot.id === milk.id)?.useBy).toBe('2027-01-02');
  });

  it.each([
    [{ digestTime: '25:00' }, 'Время в формате ЧЧ:ММ'],
    [{ timezone: 'Mars/Base' }, 'Неизвестный часовой пояс'],
    [{ bufferMinDays: 20 }, 'Минимальный запас больше максимального'],
  ])('%j is rejected', async (patch, message) => {
    const api = await setup();
    const { status, body } = await api.call<ApiError>('PATCH', '/settings', patch);
    expect(status).toBe(400);
    expect(body.error.message).toBe(message);
  });
});
