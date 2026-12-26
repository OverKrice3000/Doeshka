import { z } from 'zod';

export const PLACES = ['fridge', 'freezer', 'pantry'] as const;
export const UNITS = ['pcs', 'pack', 'g', 'kg', 'ml', 'l'] as const;
export const CATEGORIES = [
  'dairy', 'meat', 'fish', 'produce', 'bakery', 'grocery', 'ready', 'sweets', 'drinks', 'other',
] as const;

export type Place = (typeof PLACES)[number];
export type Unit = (typeof UNITS)[number];
export type Category = (typeof CATEGORIES)[number];

export const PLACE_LABELS: Record<Place, string> = {
  fridge: 'Холодильник',
  freezer: 'Морозилка',
  pantry: 'Шкаф',
};
export const UNIT_LABELS: Record<Unit, string> = { pcs: 'шт', pack: 'уп', g: 'г', kg: 'кг', ml: 'мл', l: 'л' };
export const CATEGORY_LABELS: Record<Category, string> = {
  dairy: 'Молочное и яйца',
  meat: 'Мясо и птица',
  fish: 'Рыба',
  produce: 'Овощи и фрукты',
  bakery: 'Хлеб и выпечка',
  grocery: 'Бакалея',
  ready: 'Готовая еда',
  sweets: 'Сладости',
  drinks: 'Напитки',
  other: 'Другое',
};

const daysSchema = z.number('Введите число дней').int('Введите целое число дней').min(0, 'Не меньше 0').max(3650, 'Слишком много дней');

/** Поля, которые можно задать. Значения по умолчанию есть только у создания, иначе PATCH сбрасывал бы остальное. */
const productFields = {
  name: z.string().trim().min(1, 'Введите название').max(80, 'Название длиннее 80 символов'),
  category: z.enum(CATEGORIES),
  defaultUnit: z.enum(UNITS),
  defaultPlace: z.enum(PLACES),
  defaultShelfDays: daysSchema.nullable(),
  afterOpenDays: daysSchema.nullable(),
  bufferDays: daysSchema.nullable(),
  isStaple: z.boolean(),
};

export const productCreateSchema = z.object({
  ...productFields,
  category: productFields.category.default('other'),
  defaultUnit: productFields.defaultUnit.default('pcs'),
  defaultPlace: productFields.defaultPlace.default('fridge'),
  defaultShelfDays: productFields.defaultShelfDays.default(null),
  afterOpenDays: productFields.afterOpenDays.default(null),
  bufferDays: productFields.bufferDays.default(null),
  isStaple: productFields.isStaple.default(false),
});
export type ProductCreate = z.input<typeof productCreateSchema>;

/** Ссылка на продукт справочника или новый продукт, который создаётся вместе с покупкой или рецептом. */
export const productRefSchema = z.union([
  z.object({ id: z.number().int() }),
  productCreateSchema.pick({ name: true, category: true }),
]);
export type ProductRef = z.output<typeof productRefSchema>;

export const productPatchSchema = z.object(productFields).partial();
export type ProductPatch = z.infer<typeof productPatchSchema>;

export const productSchema = z.object({
  id: z.number().int(),
  ...productFields,
  useCount: z.number().int(),
  lastUsedAt: z.string().nullable(),
});
export type Product = z.infer<typeof productSchema>;

export const productListSchema = z.object({ items: z.array(productSchema) });
export const productSuggestSchema = z.object({ items: z.array(productSchema), canCreate: z.boolean() });
export type ProductSuggest = z.infer<typeof productSuggestSchema>;
