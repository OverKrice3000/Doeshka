import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, settingsSchema } from './settings';

describe('settingsSchema', () => {
  it('принимает настройки по умолчанию', () => {
    expect(settingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });

  it.each([
    { timezone: 'Asia/Nowhere' },
    { digestTime: '24:00' },
    { digestTime: '9:00' },
    { bufferPercent: -1 },
    { bufferMinDays: 5, bufferMaxDays: 2 },
  ])('отклоняет %o', (patch) => {
    expect(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...patch }).success).toBe(false);
  });
});
