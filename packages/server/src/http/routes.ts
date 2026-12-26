import {
  lotCloseSchema,
  lotCreateSchema,
  lotPatchSchema,
  productCreateSchema,
  productPatchSchema,
  recipeCreateSchema,
  recipePatchSchema,
  settingsPatchSchema,
} from '@doeshka/core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { readSettings, type Orm } from '../db/index';
import { ServiceError } from '../services/errors';
import { closeLot, createLot, listLots, openLot, restoreLot, updateLot } from '../services/lots';
import { createRecipe, deleteRecipe, getRecipe, listRecipes, updateRecipe } from '../services/recipes';
import { updateSettings } from '../services/settings';
import { createProduct, deleteProduct, listProducts, suggest, toProduct, updateProduct } from '../services/products';

const idSchema = z.object({ id: z.coerce.number().int().positive() });
const suggestQuerySchema = z.object({ q: z.string().max(200).default('') });

function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new ServiceError('bad_request', result.error.issues[0]?.message ?? 'Неверный запрос');
}

const idOf = (request: FastifyRequest): number => parse(idSchema, request.params).id;

/** Регистрируется внутри `/api`, после проверки доступа. */
export function registerRoutes(api: FastifyInstance, orm: Orm, now: () => Date): void {
  api.get('/settings', () => readSettings(orm));
  api.patch('/settings', (request) => updateSettings(orm, parse(settingsPatchSchema, request.body)));

  api.get('/products', () => ({ items: listProducts(orm) }));
  api.get('/products/suggest', (request) => suggest(orm, parse(suggestQuerySchema, request.query).q));
  api.post('/products', (request, reply) =>
    reply.code(201).send(toProduct(createProduct(orm, parse(productCreateSchema, request.body)))),
  );
  api.patch('/products/:id', (request) => updateProduct(orm, idOf(request), parse(productPatchSchema, request.body)));
  api.delete('/products/:id', (request, reply) => {
    deleteProduct(orm, idOf(request));
    return reply.code(204).send();
  });

  api.get('/lots', () => listLots(orm, now()));
  api.post('/lots', (request, reply) =>
    reply.code(201).send(createLot(orm, parse(lotCreateSchema, request.body), now())),
  );
  api.patch('/lots/:id', (request) => updateLot(orm, idOf(request), parse(lotPatchSchema, request.body), now()));
  api.post('/lots/:id/open', (request) => openLot(orm, idOf(request), now()));
  api.post('/lots/:id/close', (request) => closeLot(orm, idOf(request), parse(lotCloseSchema, request.body), now()));
  api.post('/lots/:id/restore', (request) => restoreLot(orm, idOf(request), now()));

  api.get('/recipes', () => listRecipes(orm, now()));
  api.get('/recipes/:id', (request) => getRecipe(orm, idOf(request), now()));
  api.post('/recipes', (request, reply) =>
    reply.code(201).send(createRecipe(orm, parse(recipeCreateSchema, request.body), now())),
  );
  api.patch('/recipes/:id', (request) => updateRecipe(orm, idOf(request), parse(recipePatchSchema, request.body), now()));
  api.delete('/recipes/:id', (request, reply) => {
    deleteRecipe(orm, idOf(request));
    return reply.code(204).send();
  });
}
