import {
  apiErrorSchema,
  lotListSchema,
  lotSchema,
  productListSchema,
  productSchema,
  productSuggestSchema,
  recipeListSchema,
  recipeSchema,
  settingsSchema,
  type ApiErrorCode,
  type LotClose,
  type LotCreate,
  type LotPatch,
  type ProductCreate,
  type ProductPatch,
  type RecipeCreate,
  type RecipePatch,
  type SettingsPatch,
} from '@doeshka/core';
import { z } from 'zod';
import { webApp } from './telegram';

const TIMEOUT_MS = 15_000;

export class RequestError extends Error {
  constructor(
    readonly code: ApiErrorCode | 'network',
    message = '',
  ) {
    super(message);
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

async function request<T>(method: Method, path: string, schema: z.ZodType<T>, payload?: object): Promise<T> {
  let response: Response;
  let body: unknown;
  try {
    // Адрес строится от страницы: приложение может лежать на любой подстранице.
    response = await fetch(new URL(`api/${path}`, document.baseURI), {
      method,
      headers: {
        authorization: `tma ${webApp?.initData ?? ''}`,
        ...(payload && { 'content-type': 'application/json' }),
      },
      body: payload ? JSON.stringify(payload) : null,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = response.status === 204 ? null : await response.json();
  } catch {
    throw new RequestError('network');
  }
  if (!response.ok) {
    const error = apiErrorSchema.safeParse(body).data?.error;
    throw new RequestError(error?.code ?? 'network', error?.message);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new RequestError('internal');
  return parsed.data;
}

export const api = {
  settings: () => request('GET', 'settings', settingsSchema),
  updateSettings: (patch: SettingsPatch) => request('PATCH', 'settings', settingsSchema, patch),

  products: () => request('GET', 'products', productListSchema),
  suggest: (query: string) => request('GET', `products/suggest?q=${encodeURIComponent(query)}`, productSuggestSchema),
  createProduct: (product: ProductCreate) => request('POST', 'products', productSchema, product),
  updateProduct: (id: number, patch: ProductPatch) => request('PATCH', `products/${id}`, productSchema, patch),
  deleteProduct: (id: number) => request('DELETE', `products/${id}`, z.null()),

  lots: () => request('GET', 'lots', lotListSchema),
  createLot: (lot: LotCreate) => request('POST', 'lots', lotSchema, lot),
  updateLot: (id: number, patch: LotPatch) => request('PATCH', `lots/${id}`, lotSchema, patch),
  openLot: (id: number) => request('POST', `lots/${id}/open`, lotSchema),
  closeLot: (id: number, status: LotClose['status']) => request('POST', `lots/${id}/close`, lotSchema, { status }),
  restoreLot: (id: number) => request('POST', `lots/${id}/restore`, lotSchema),

  recipes: () => request('GET', 'recipes', recipeListSchema),
  createRecipe: (recipe: RecipeCreate) => request('POST', 'recipes', recipeSchema, recipe),
  updateRecipe: (id: number, patch: RecipePatch) => request('PATCH', `recipes/${id}`, recipeSchema, patch),
  deleteRecipe: (id: number) => request('DELETE', `recipes/${id}`, z.null()),
};

/** Короткий текст для сообщения рядом с действием, которое не удалось. */
export function errorText(error: unknown): string {
  if (!(error instanceof RequestError)) return 'Что-то сломалось. Попробуйте ещё раз.';
  switch (error.code) {
    case 'network':
      return 'Нет связи с сервером. Попробуйте ещё раз.';
    case 'unauthorized':
    case 'expired':
      return 'Сеанс устарел. Закройте приложение и откройте его снова.';
    case 'forbidden':
      return 'Нет доступа.';
    case 'bad_request':
    case 'conflict':
    case 'not_found':
      return error.message || 'Не получилось сохранить.';
    default:
      return 'Сервер ответил с ошибкой. Попробуйте ещё раз.';
  }
}
