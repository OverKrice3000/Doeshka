import type { Lot, LotList } from '@doeshka/core';
import { GrammyError, type Bot, type Context } from 'grammy';
import type { FastifyBaseLogger } from 'fastify';
import type { Orm } from '../db/index';
import { dueDaily, findDigestLots, recordDaily, recordManual, skipDaily, todayDigest } from '../services/digests';
import { ServiceError } from '../services/errors';
import { closeLot, getLots, restoreLot, snoozeLot, unsnoozeLot } from '../services/lots';
import { ACTIONS, doneText, LOT_BUTTON, PAGE_BUTTON, renderDigest } from './digest-view';
import { describeBotError } from './errors';

type Action = (typeof ACTIONS)[keyof typeof ACTIONS];

async function send(bot: Bot, userId: number, list: LotList): Promise<number> {
  const { text, keyboard } = renderDigest(list);
  const message = await bot.api.sendMessage(userId, text, { parse_mode: 'HTML', reply_markup: keyboard });
  return message.message_id;
}

/** The /today command and the buttons below digests. */
export function registerDigest(bot: Bot, orm: Orm, now: () => Date): void {
  bot.chatType('private').command('today', async (ctx) => {
    const list = todayDigest(orm, now());
    if (list.items.length === 0) {
      await ctx.reply('Сегодня ничего срочного.');
      return;
    }
    recordManual(orm, ctx.from.id, list, await send(bot, ctx.from.id, list), now());
  });

  bot.callbackQuery(LOT_BUTTON, async (ctx) => {
    const [, code, id, page] = ctx.match as RegExpMatchArray;
    let answer: string;
    try {
      answer = applyAction(orm, ACTIONS[code as keyof typeof ACTIONS], Number(id), now());
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error;
      answer = error.message;
    }
    await answerAndRedraw(ctx, orm, Number(page), now(), answer);
  });

  bot.callbackQuery(PAGE_BUTTON, (ctx) => answerAndRedraw(ctx, orm, Number(ctx.match[1]), now()));

  bot.on('callback_query', (ctx) => ctx.answerCallbackQuery({ text: 'Кнопка устарела. Отправьте /today.' }));
}

/** Pressing twice or pressing an already handled product changes nothing and shows its state. */
function applyAction(orm: Orm, action: Action, id: number, now: Date): string {
  const { today, items } = getLots(orm, [id], now);
  const [before] = items;
  if (!before) throw new ServiceError('not_found', 'Покупка не найдена');

  const describe = (lot: Lot) => {
    const text = doneText(lot, today)?.text;
    return text ? `${lot.product.name}: ${text}` : `${lot.product.name}: снова в запасах`;
  };
  if (action === 'restore') {
    return describe(before.status === 'active' ? unsnoozeLot(orm, id, now) : restoreLot(orm, id, now));
  }
  if (before.status !== 'active') return describe(before);
  return describe(action === 'snooze' ? snoozeLot(orm, id, now) : closeLot(orm, id, { status: action }, now));
}

async function answerAndRedraw(ctx: Context, orm: Orm, page: number, now: Date, answer?: string): Promise<void> {
  const messageId = ctx.callbackQuery?.message?.message_id;
  const list = messageId === undefined || !ctx.from ? null : findDigestLots(orm, ctx.from.id, messageId, now);
  const text = list ? answer : [answer, 'Сообщение устарело, отправьте /today.'].filter(Boolean).join('\n');
  // The action is already saved. If the press took long to arrive, it can no longer be answered, but the message still needs an update.
  await ctx.answerCallbackQuery(text ? { text } : {}).catch(ignoreBadRequest);
  if (!list) return;
  const view = renderDigest(list, page);
  // A second press renders the same message, and Telegram answers "message is not modified".
  await ctx.editMessageText(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard }).catch(ignoreBadRequest);
}

function ignoreBadRequest(error: unknown): void {
  if (!(error instanceof GrammyError && error.error_code === 400)) throw error;
}

/** Sends the daily digests that are due. Called once a minute. */
export function createDailySender(
  bot: Bot,
  orm: Orm,
  userIds: ReadonlySet<number>,
  log: FastifyBaseLogger,
  now: () => Date = () => new Date(),
): () => Promise<void> {
  const retryAt = new Map<number, number>();

  async function sendDaily(userId: number): Promise<void> {
    if ((retryAt.get(userId) ?? 0) > now().getTime()) return;
    const daily = dueDaily(orm, userId, now());
    if (!daily) return;
    if (daily.entries.length === 0) {
      skipDaily(orm, userId, daily.date, now());
      return;
    }
    let messageId: number;
    try {
      messageId = await send(bot, userId, { today: daily.date, items: daily.entries.map(({ lot }) => lot) });
    } catch (error) {
      const code = error instanceof GrammyError ? error.error_code : null;
      const retryAfter = error instanceof GrammyError ? error.parameters.retry_after : undefined;
      if (retryAfter !== undefined) retryAt.set(userId, now().getTime() + retryAfter * 1000);
      // The user blocked the bot or has not pressed /start yet: retrying every minute is pointless, the next attempt is tomorrow.
      const isRefused = code === 403 || code === 400;
      if (isRefused) skipDaily(orm, userId, daily.date, now());
      log.warn({ userId, bot: describeBotError(error), retry: !isRefused }, 'Digest not sent');
      return;
    }
    recordDaily(orm, userId, daily, messageId, now());
    log.info({ userId, lots: daily.entries.length }, 'Digest sent');
  }

  return async () => {
    for (const userId of userIds) {
      try {
        await sendDaily(userId);
      } catch (error) {
        log.error({ userId, err: error }, 'Failed to prepare the digest');
      }
    }
  };
}
