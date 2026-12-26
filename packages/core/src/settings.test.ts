import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, settingsSchema } from './settings';

describe('settingsSchema', () => {
  it('accepts the default settings', () => {
    expect(settingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });

  it.each([
    { timezone: 'Asia/Nowhere' },
    { digestTime: '24:00' },
    { digestTime: '9:00' },
    { bufferPercent: -1 },
    { bufferMinDays: 5, bufferMaxDays: 2 },
  ])('rejects %o', (patch) => {
    expect(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...patch }).success).toBe(false);
  });
});
