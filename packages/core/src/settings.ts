import { z } from 'zod';

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('ru', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const bufferDaysSchema = z
  .number('Введите число дней')
  .int('Нужно целое число')
  .min(0, 'Не меньше 0')
  .max(365, 'Не больше 365');

const settingsFields = z.object({
  timezone: z.string().refine(isTimeZone, 'Неизвестный часовой пояс'),
  digestTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Время в формате ЧЧ:ММ'),
  bufferPercent: z
    .number('Введите процент')
    .int('Нужно целое число')
    .min(0, 'Не меньше 0')
    .max(100, 'Не больше 100'),
  bufferMinDays: bufferDaysSchema,
  bufferMaxDays: bufferDaysSchema,
});

export const settingsSchema = settingsFields
  .refine((s) => s.bufferMinDays <= s.bufferMaxDays, {
    message: 'Минимальный запас больше максимального',
    path: ['bufferMinDays'],
  });
export type Settings = z.infer<typeof settingsSchema>;

/** The server compares the margin limits with each other: a PATCH may contain only one of them. */
export const settingsPatchSchema = settingsFields.partial();
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

export const DEFAULT_SETTINGS: Settings = {
  timezone: 'Asia/Yerevan',
  digestTime: '10:00',
  bufferPercent: 10,
  bufferMinDays: 1,
  bufferMaxDays: 14,
};
