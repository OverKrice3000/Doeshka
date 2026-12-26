import type { IsoDate } from './dates';
import type { Expiry } from './expiry';

/** О чём напоминание. `due` приходит каждый день, поэтому в нём есть дата, остальные — один раз. */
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
  /** День прошлой ежедневной сводки этого пользователя. */
  lastDailyOn: IsoDate | null;
  wasSent: (lot: T, kind: NotificationKind) => boolean;
}

/** Что войдёт в ежедневную сводку. Порядок покупок сохраняется. */
export function selectForDaily<T extends DigestLot>(
  lots: readonly T[],
  { today, lastDailyOn, wasSent }: DailyContext<T>,
): { lot: T; kind: NotificationKind }[] {
  return lots.flatMap((lot) => {
    const kind = notificationKind(lot, today);
    if (kind === null || isSnoozed(lot, today)) return [];
    // Отложенный продукт приходит, даже если о нём уже напоминали. Если в назначенный день сводки не было — в следующей.
    const isSnoozeDue = lot.snoozedUntil !== null && (lastDailyOn === null || lastDailyOn < lot.snoozedUntil);
    return isSnoozeDue || !wasSent(lot, kind) ? [{ lot, kind }] : [];
  });
}

/** Что показать по команде: всё срочное, даже если о нём уже напоминали. */
export const selectForToday = <T extends DigestLot>(lots: readonly T[], today: IsoDate): T[] =>
  lots.filter((lot) => notificationKind(lot, today) !== null && !isSnoozed(lot, today));
