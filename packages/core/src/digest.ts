import type { IsoDate } from './dates';
import type { Expiry } from './expiry';

/** What the reminder is about. `due` is sent every day, so it includes the date; the others are sent once. */
export type NotificationKind = 'soon' | 'tomorrow' | `due:${IsoDate}` | 'expired';

export function notificationKind(expiry: Pick<Expiry, 'state' | 'daysLeft'>, today: IsoDate): NotificationKind | null {
  switch (expiry.state) {
    case 'expired':
      return 'expired';
    case 'today':
      return `due:${today}`;
    case 'soon':
      return expiry.daysLeft === 1 ? 'tomorrow' : 'soon';
    case 'ok':
      return null;
  }
}

type DigestLot = Pick<Expiry, 'state' | 'daysLeft'> & { snoozedUntil: IsoDate | null };

export const isSnoozed = (lot: Pick<DigestLot, 'snoozedUntil'>, today: IsoDate): boolean =>
  lot.snoozedUntil !== null && today < lot.snoozedUntil;

export interface DailyContext<T> {
  today: IsoDate;
  /** Date of this user's previous daily digest. */
  lastDailyOn: IsoDate | null;
  wasSent: (lot: T, kind: NotificationKind) => boolean;
}

/** What goes into the daily digest. Keeps the order of the lots. */
export function selectForDaily<T extends DigestLot>(
  lots: readonly T[],
  { today, lastDailyOn, wasSent }: DailyContext<T>,
): { lot: T; kind: NotificationKind }[] {
  return lots.flatMap((lot) => {
    const kind = notificationKind(lot, today);
    if (kind === null || isSnoozed(lot, today)) return [];
    // A snoozed product is included even if it was already reminded about. If there was no digest that day, it goes into the next one.
    const isSnoozeDue = lot.snoozedUntil !== null && (lastDailyOn === null || lastDailyOn < lot.snoozedUntil);
    return isSnoozeDue || !wasSent(lot, kind) ? [{ lot, kind }] : [];
  });
}

/** What to show on command: everything urgent, even if already reminded about. */
export const selectForToday = <T extends DigestLot>(lots: readonly T[], today: IsoDate): T[] =>
  lots.filter((lot) => notificationKind(lot, today) !== null && !isSnoozed(lot, today));
