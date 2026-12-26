import { z } from 'zod';

/** Коды ошибок, по которым интерфейс выбирает текст и действие. */
export const apiErrorCodeSchema = z.enum([
  'unauthorized', // нет initData или подпись неверна
  'expired', // подпись верна, но данные старше 24 часов
  'forbidden', // пользователя нет в белом списке
  'not_found',
  'conflict', // название занято или продукт используется
  'bad_request',
  'internal',
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({ code: apiErrorCodeSchema, message: z.string() }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
