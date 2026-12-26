import { z } from 'zod';

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('ru', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const settingsSchema = z
  .object({
    timezone: z.string().refine(isTimeZone, 'Неизвестный часовой пояс'),
    digestTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Время в формате ЧЧ:ММ'),
    bufferPercent: z.number().int().min(0).max(100),
    bufferMinDays: z.number().int().min(0),
    bufferMaxDays: z.number().int().min(0),
  })
  .refine((s) => s.bufferMinDays <= s.bufferMaxDays, {
    message: 'Минимальный запас больше максимального',
    path: ['bufferMinDays'],
  });
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  timezone: 'Asia/Yerevan',
  digestTime: '10:00',
  bufferPercent: 10,
  bufferMinDays: 1,
  bufferMaxDays: 14,
};
