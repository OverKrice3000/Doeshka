import { settingsSchema, type Settings, type SettingsPatch } from '@doeshka/core';
import { eq } from 'drizzle-orm';
import { readSettings, type Orm } from '../db/index';
import { settings } from '../db/schema';
import { ServiceError } from './errors';

export function updateSettings(orm: Orm, patch: SettingsPatch): Settings {
  return orm.transaction((tx) => {
    const result = settingsSchema.safeParse({ ...readSettings(tx), ...patch });
    if (!result.success) throw new ServiceError('bad_request', result.error.issues[0]?.message ?? 'Неверные настройки');
    tx.update(settings).set(result.data).where(eq(settings.id, 1)).run();
    return result.data;
  });
}
