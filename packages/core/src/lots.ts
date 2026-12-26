import { z } from 'zod';
import { isoDateSchema } from './dates';
import { EXPIRY_STATES } from './expiry';
import { PLACES, productRefSchema, productSchema, UNITS } from './products';

export const LOT_STATUSES = ['active', 'eaten', 'discarded'] as const;
export type LotStatus = (typeof LOT_STATUSES)[number];

const lotFields = {
  note: z.string().trim().max(120, 'Заметка длиннее 120 символов'),
  quantity: z.number('Введите количество').positive('Количество должно быть больше нуля').max(100_000, 'Слишком большое количество'),
  unit: z.enum(UNITS),
  place: z.enum(PLACES),
  purchasedOn: isoDateSchema,
  expiresOn: isoDateSchema,
};

export const EXPIRES_BEFORE_PURCHASE = 'Срок годности раньше даты покупки';
export const OPENED_BEFORE_PURCHASE = 'Вскрыто раньше, чем куплено';

/** Either a product from the catalog or a new one, created together with the lot. */
export const lotCreateSchema = z
  .object({
    ...lotFields,
    note: lotFields.note.default(''),
    product: productRefSchema,
  })
  .refine((lot) => lot.expiresOn >= lot.purchasedOn, { message: EXPIRES_BEFORE_PURCHASE, path: ['expiresOn'] });
export type LotCreate = z.input<typeof lotCreateSchema>;

/** The server checks that the dates are consistent: a PATCH may contain only one of them. */
export const lotPatchSchema = z.object({ ...lotFields, openedOn: isoDateSchema.nullable() }).partial();
export type LotPatch = z.infer<typeof lotPatchSchema>;

export const lotCloseSchema = z.object({ status: z.enum(['eaten', 'discarded']) });
export type LotClose = z.infer<typeof lotCloseSchema>;

export const lotSchema = z.object({
  id: z.number().int(),
  ...lotFields,
  openedOn: isoDateSchema.nullable(),
  status: z.enum(LOT_STATUSES),
  /** The product is left out of bot digests until this date. */
  snoozedUntil: isoDateSchema.nullable(),
  product: productSchema,
  useBy: isoDateSchema,
  hardExpiry: isoDateSchema,
  daysLeft: z.number().int(),
  state: z.enum(EXPIRY_STATES),
});
export type Lot = z.infer<typeof lotSchema>;

export const lotListSchema = z.object({ today: isoDateSchema, items: z.array(lotSchema) });
export type LotList = z.infer<typeof lotListSchema>;
