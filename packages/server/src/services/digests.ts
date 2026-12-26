import {
  selectForDaily,
  selectForToday,
  timeIn,
  todayIn,
  type IsoDate,
  type Lot,
  type LotList,
  type NotificationKind,
} from '@doeshka/core';
import { and, desc, eq } from 'drizzle-orm';
import { readSettings, type Orm } from '../db/index';
import { digests, notifications } from '../db/schema';
import { getLots, listLots } from './lots';

export interface DailyDigest {
  date: IsoDate;
  entries: { lot: Lot; kind: NotificationKind }[];
}

/** The digest that is due. null: too early, or it was already sent today. */
export function dueDaily(orm: Orm, userId: number, now: Date): DailyDigest | null {
  const { timezone, digestTime } = readSettings(orm);
  if (timeIn(timezone, now) < digestTime) return null;
  const last = orm
    .select({ date: digests.date })
    .from(digests)
    .where(and(eq(digests.userId, userId), eq(digests.isDaily, true)))
    .orderBy(desc(digests.date))
    .limit(1)
    .get();
  const date = todayIn(timezone, now);
  // The previous digest date may be later than today: a time zone change sometimes moves "today" back.
  if (last && last.date >= date) return null;

  const sent = new Set(
    orm
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .all()
      .map(({ lotId, kind }) => `${lotId} ${kind}`),
  );
  const entries = selectForDaily(listLots(orm, now).items, {
    today: date,
    lastDailyOn: last?.date ?? null,
    wasSent: (lot, kind) => sent.has(`${lot.id} ${kind}`),
  });
  return { date, entries };
}

/** Records a sent digest. */
export function recordDaily(orm: Orm, userId: number, { date, entries }: DailyDigest, messageId: number, now: Date): void {
  const sentAt = now.toISOString();
  orm.transaction((tx) => {
    tx.insert(digests)
      .values({ userId, date, isDaily: true, messageId, lotIds: entries.map(({ lot }) => lot.id), sentAt })
      .run();
    for (const { lot, kind } of entries) {
      tx.insert(notifications).values({ userId, lotId: lot.id, kind, sentAt }).onConflictDoNothing().run();
    }
  });
}

/** Closes the day without a message: nothing to report, or Telegram refused. */
export function skipDaily(orm: Orm, userId: number, date: IsoDate, now: Date): void {
  orm
    .insert(digests)
    .values({ userId, date, isDaily: true, messageId: null, lotIds: [], sentAt: now.toISOString() })
    .run();
}

/** A digest requested by command. Does not affect the daily one. */
export function todayDigest(orm: Orm, now: Date): LotList {
  const { today, items } = listLots(orm, now);
  return { today, items: selectForToday(items, today) };
}

export function recordManual(orm: Orm, userId: number, { today, items }: LotList, messageId: number, now: Date): void {
  orm
    .insert(digests)
    .values({ userId, date: today, isDaily: false, messageId, lotIds: items.map((lot) => lot.id), sentAt: now.toISOString() })
    .run();
}

/** Lots from a sent message in their current state. */
export function findDigestLots(orm: Orm, userId: number, messageId: number, now: Date): LotList | null {
  const digest = orm
    .select({ lotIds: digests.lotIds })
    .from(digests)
    .where(and(eq(digests.userId, userId), eq(digests.messageId, messageId)))
    .get();
  return digest ? getLots(orm, digest.lotIds, now) : null;
}
