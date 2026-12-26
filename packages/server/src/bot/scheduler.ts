import { setTimeout as sleep } from 'node:timers/promises';

const INTERVAL_MS = 60_000;

/** Выполняет задачу сразу и затем раз в минуту. Запуски не накладываются друг на друга. */
export function startScheduler(task: () => Promise<void>, intervalMs = INTERVAL_MS): { stop(): Promise<void> } {
  const abort = new AbortController();
  const loop = (async () => {
    while (!abort.signal.aborted) {
      await task();
      await sleep(intervalMs, undefined, { signal: abort.signal }).catch(() => undefined);
    }
  })();
  return {
    // Начатая отправка доводится до конца: иначе сообщение ушло бы, а запись о нём пропала.
    stop: async () => {
      abort.abort();
      await loop;
    },
  };
}
