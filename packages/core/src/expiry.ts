import { addDays, diffDays, maxDate, minDate, type IsoDate } from './dates';
import type { Settings } from './settings';

export const EXPIRY_STATES = ['expired', 'today', 'soon', 'ok'] as const;
export type ExpiryState = (typeof EXPIRY_STATES)[number];
export const EXPIRY_STATE_LABELS: Record<ExpiryState, string> = {
  expired: 'Срок вышел',
  today: 'Съесть сегодня',
  soon: 'Скоро',
  ok: 'В порядке',
};

const SOON_DAYS = 3;

export interface ExpiryInput {
  purchasedOn: IsoDate;
  expiresOn: IsoDate;
  openedOn: IsoDate | null;
  afterOpenDays: number | null;
  productBufferDays: number | null;
}

export interface Expiry {
  /** Use-by date, with the safety margin. */
  useBy: IsoDate;
  /** Actual expiry date. */
  hardExpiry: IsoDate;
  /** Until `useBy`, can be negative. */
  daysLeft: number;
  state: ExpiryState;
}

type BufferSettings = Pick<Settings, 'bufferPercent' | 'bufferMinDays' | 'bufferMaxDays'>;

export function bufferDays(termDays: number, productBufferDays: number | null, settings: BufferSettings): number {
  if (productBufferDays !== null) return productBufferDays;
  const calculated = Math.round((termDays * settings.bufferPercent) / 100);
  return Math.min(Math.max(calculated, settings.bufferMinDays), settings.bufferMaxDays);
}

/** Plan, section 6.1. */
export function computeExpiry(input: ExpiryInput, settings: BufferSettings, today: IsoDate): Expiry {
  const buffer = bufferDays(diffDays(input.purchasedOn, input.expiresOn), input.productBufferDays, settings);
  let useBy = maxDate(addDays(input.expiresOn, -buffer), input.purchasedOn);
  let hardExpiry = input.expiresOn;
  if (input.openedOn !== null && input.afterOpenDays !== null) {
    const byOpening = addDays(input.openedOn, input.afterOpenDays);
    useBy = minDate(useBy, byOpening);
    hardExpiry = minDate(hardExpiry, byOpening);
  }
  const daysLeft = diffDays(today, useBy);
  return { useBy, hardExpiry, daysLeft, state: stateOf(daysLeft, today > hardExpiry) };
}

function stateOf(daysLeft: number, isPastHardExpiry: boolean): ExpiryState {
  if (isPastHardExpiry) return 'expired';
  if (daysLeft <= 0) return 'today';
  return daysLeft <= SOON_DAYS ? 'soon' : 'ok';
}
