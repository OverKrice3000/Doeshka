import { setTimeout as sleep } from 'node:timers/promises';

const INTERVAL_MS = 60_000;

/** Runs the task immediately and then once a minute. Runs never overlap. */
export function startScheduler(task: () => Promise<void>, intervalMs = INTERVAL_MS): { stop(): Promise<void> } {
  const abort = new AbortController();
  const loop = (async () => {
    while (!abort.signal.aborted) {
      await task();
      await sleep(intervalMs, undefined, { signal: abort.signal }).catch(() => undefined);
    }
  })();
  return {
    // A started delivery is finished: otherwise the message would be sent but its record lost.
    stop: async () => {
      abort.abort();
      await loop;
    },
  };
}
