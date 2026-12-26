import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const MAX_AGE_SECONDS = 24 * 60 * 60;
const MAX_CLOCK_SKEW_SECONDS = 5 * 60;

const userSchema = z.object({ id: z.number().int().positive(), first_name: z.string().default('') });
export type TelegramUser = z.infer<typeof userSchema>;

export type InitDataResult =
  | { ok: true; user: TelegramUser }
  | { ok: false; reason: 'unauthorized' | 'expired' };

/**
 * Validation as described at https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 * Only hash is excluded from the string: signature is part of the signed data.
 */
export function verifyInitData(initData: string, botToken: string, now: Date): InitDataResult {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash') ?? '';
  if (!/^[0-9a-f]{64}$/i.test(hash)) return { ok: false, reason: 'unauthorized' };
  params.delete('hash');

  const dataCheckString = [...params]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(dataCheckString).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) return { ok: false, reason: 'unauthorized' };

  const authDate = Number(params.get('auth_date'));
  const age = now.getTime() / 1000 - authDate;
  if (!Number.isInteger(authDate) || age < -MAX_CLOCK_SKEW_SECONDS) return { ok: false, reason: 'unauthorized' };
  if (age > MAX_AGE_SECONDS) return { ok: false, reason: 'expired' };

  const user = parseUser(params.get('user'));
  return user ? { ok: true, user } : { ok: false, reason: 'unauthorized' };
}

function parseUser(raw: string | null): TelegramUser | null {
  if (!raw) return null;
  try {
    return userSchema.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}
