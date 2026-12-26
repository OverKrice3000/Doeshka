import { setTimeout as sleep } from 'node:timers/promises';
import type { Bot } from 'grammy';
import type { FastifyBaseLogger } from 'fastify';
import { describeBotError } from './errors';

export interface BotRunner {
  isHealthy(): boolean;
  stop(): Promise<void>;
}

/** Держит long polling. После сбоя запускает его снова с растущей паузой, до минуты. */
export function runBot(bot: Bot, log: FastifyBaseLogger, onReady: () => Promise<void>): BotRunner {
  const abort = new AbortController();
  let healthy = false;

  bot.catch(({ error, ctx }) => {
    log.error({ updateId: ctx.update.update_id, bot: describeBotError(error) }, 'Ошибка обработки сообщения');
  });

  const loop = (async () => {
    let delay = 2_000;
    while (!abort.signal.aborted) {
      try {
        await bot.start({
          onStart: (me) => {
            healthy = true;
            delay = 2_000;
            log.info({ username: me.username }, 'Бот запущен');
            // Без меню бот работает, поэтому сбой здесь его не останавливает.
            onReady().catch((error: unknown) => {
              log.warn({ bot: describeBotError(error) }, 'Не удалось настроить меню бота');
            });
          },
        });
      } catch (error) {
        log.error({ bot: describeBotError(error), retryInMs: delay }, 'Бот остановился');
      }
      healthy = false;
      await sleep(delay, undefined, { signal: abort.signal }).catch(() => undefined);
      delay = Math.min(delay * 2, 60_000);
    }
  })();

  return {
    isHealthy: () => healthy,
    stop: async () => {
      abort.abort();
      healthy = false;
      await bot.stop().catch(() => undefined);
      await loop;
    },
  };
}
