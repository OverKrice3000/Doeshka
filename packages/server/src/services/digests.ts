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

/** Сводка, которую пора отправить. null — ещё рано или сегодня она уже была. */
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
  // Дата прошлой сводки может быть и больше: после смены часового пояса «сегодня» иногда сдвигается назад.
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

/** Запоминает отправленную сводку. */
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

/** Закрывает день без сообщения: сообщать не о чем или Telegram отказал. */
export function skipDaily(orm: Orm, userId: number, date: IsoDate, now: Date): void {
  orm
    .insert(digests)
    .values({ userId, date, isDaily: true, messageId: null, lotIds: [], sentAt: now.toISOString() })
    .run();
}

/** Сводка по команде. На ежедневную не влияет. */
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

/** Покупки из отправленного сообщения в их нынешнем состоянии. */
export function findDigestLots(orm: Orm, userId: number, messageId: number, now: Date): LotList | null {
  const digest = orm
    .select({ lotIds: digests.lotIds })
    .from(digests)
    .where(and(eq(digests.userId, userId), eq(digests.messageId, messageId)))
    .get();
  return digest ? getLots(orm, digest.lotIds, now) : null;
}
