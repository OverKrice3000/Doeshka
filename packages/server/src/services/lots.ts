import {
  addDays,
  computeExpiry,
  diffDays,
  EXPIRES_BEFORE_PURCHASE,
  OPENED_BEFORE_PURCHASE,
  todayIn,
  type IsoDate,
  type Lot,
  type LotClose,
  type LotList,
  type LotPatch,
  type lotCreateSchema,
  type Settings,
} from '@doeshka/core';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { readSettings, type Orm } from '../db/index';
import { lots, notifications, products } from '../db/schema';
import { ServiceError } from './errors';
import { createProduct, findProduct, findProductByName, toProduct } from './products';

interface Context {
  settings: Settings;
  today: IsoDate;
}

function contextOf(orm: Orm, now: Date): Context {
  const settings = readSettings(orm);
  return { settings, today: todayIn(settings.timezone, now) };
}

function toLot(
  { lots: lot, products: productRow }: { lots: typeof lots.$inferSelect; products: typeof products.$inferSelect },
  { settings, today }: Context,
): Lot {
  const { id, note, quantity, unit, place, purchasedOn, expiresOn, openedOn, status, snoozedUntil } = lot;
  const product = toProduct(productRow);
  const expiry = computeExpiry(
    { purchasedOn, expiresOn, openedOn, afterOpenDays: product.afterOpenDays, productBufferDays: product.bufferDays },
    settings,
    today,
  );
  return { id, note, quantity, unit, place, purchasedOn, expiresOn, openedOn, status, snoozedUntil, product, ...expiry };
}

const selectLots = (orm: Orm) => orm.select().from(lots).innerJoin(products, eq(lots.productId, products.id));

function getLot(orm: Orm, id: number, context: Context): Lot {
  const row = selectLots(orm).where(eq(lots.id, id)).get();
  if (!row) throw new ServiceError('not_found', 'Покупка не найдена');
  return toLot(row, context);
}

/** Покупки в любом состоянии, в порядке переданных ID. */
export function getLots(orm: Orm, ids: number[], now: Date): LotList {
  const context = contextOf(orm, now);
  const rows = selectLots(orm).where(inArray(lots.id, ids)).all();
  const items = rows.map((row) => toLot(row, context)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return { today: context.today, items };
}

/** Активные покупки, самые срочные — первыми. */
export function listLots(orm: Orm, now: Date): LotList {
  const context = contextOf(orm, now);
  const items = selectLots(orm)
    .where(eq(lots.status, 'active'))
    .all()
    .map((row) => toLot(row, context))
    .sort(
      (a, b) =>
        a.useBy.localeCompare(b.useBy) ||
        a.hardExpiry.localeCompare(b.hardExpiry) ||
        a.product.name.localeCompare(b.product.name, 'ru') ||
        a.id - b.id,
    );
  return { today: context.today, items };
}

export function createLot(orm: Orm, { product: ref, ...fields }: z.output<typeof lotCreateSchema>, now: Date): Lot {
  return orm.transaction((tx) => {
    const shelfDays = diffDays(fields.purchasedOn, fields.expiresOn);
    // Новый продукт запоминает место, единицу и срок первой покупки.
    const product =
      'id' in ref
        ? findProduct(tx, ref.id)
        : (findProductByName(tx, ref.name) ??
          createProduct(tx, {
            ...ref,
            defaultUnit: fields.unit,
            defaultPlace: fields.place,
            defaultShelfDays: shelfDays,
          }));
    tx.update(products)
      .set({
        useCount: sql`${products.useCount} + 1`,
        lastUsedAt: now.toISOString(),
        defaultShelfDays: product.defaultShelfDays ?? shelfDays,
      })
      .where(eq(products.id, product.id))
      .run();
    const { id } = tx
      .insert(lots)
      .values({ ...fields, productId: product.id })
      .returning({ id: lots.id })
      .get();
    return getLot(tx, id, contextOf(tx, now));
  });
}

export function updateLot(orm: Orm, id: number, patch: LotPatch, now: Date): Lot {
  return orm.transaction((tx) => {
    const context = contextOf(tx, now);
    const current = getLot(tx, id, context);
    const next = { ...current, ...patch };
    if (next.expiresOn < next.purchasedOn) throw new ServiceError('bad_request', EXPIRES_BEFORE_PURCHASE);
    if (next.openedOn !== null && next.openedOn < next.purchasedOn) {
      throw new ServiceError('bad_request', OPENED_BEFORE_PURCHASE);
    }
    if (Object.keys(patch).length > 0) tx.update(lots).set(patch).where(eq(lots.id, id)).run();
    const updated = getLot(tx, id, context);
    // Срок исправили — о новом нужно напомнить заново.
    if (updated.useBy !== current.useBy || updated.hardExpiry !== current.hardExpiry) {
      tx.delete(notifications).where(eq(notifications.lotId, id)).run();
    }
    return updated;
  });
}

/** Действия ниже идемпотентны: повторное нажатие ничего не меняет и не приводит к ошибке. */
export function openLot(orm: Orm, id: number, now: Date): Lot {
  const context = contextOf(orm, now);
  const { openedOn, purchasedOn } = getLot(orm, id, context);
  if (openedOn === null) {
    const date = context.today < purchasedOn ? purchasedOn : context.today;
    orm.update(lots).set({ openedOn: date }).where(eq(lots.id, id)).run();
  }
  return getLot(orm, id, context);
}

export function closeLot(orm: Orm, id: number, { status }: LotClose, now: Date): Lot {
  orm
    .update(lots)
    .set({ status, closedAt: now.toISOString() })
    .where(and(eq(lots.id, id), eq(lots.status, 'active')))
    .run();
  return getLot(orm, id, contextOf(orm, now));
}

export function restoreLot(orm: Orm, id: number, now: Date): Lot {
  orm.update(lots).set({ status: 'active', closedAt: null }).where(eq(lots.id, id)).run();
  return getLot(orm, id, contextOf(orm, now));
}

/** Убирает покупку из сводок до завтра. */
export function snoozeLot(orm: Orm, id: number, now: Date): Lot {
  const context = contextOf(orm, now);
  orm
    .update(lots)
    .set({ snoozedUntil: addDays(context.today, 1) })
    .where(and(eq(lots.id, id), eq(lots.status, 'active')))
    .run();
  return getLot(orm, id, context);
}

export function unsnoozeLot(orm: Orm, id: number, now: Date): Lot {
  orm.update(lots).set({ snoozedUntil: null }).where(eq(lots.id, id)).run();
  return getLot(orm, id, contextOf(orm, now));
}
