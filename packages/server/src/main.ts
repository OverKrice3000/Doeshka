import { createBot, setupMenu } from './bot/bot';
import { createDailySender } from './bot/digest';
import { runBot, type BotRunner } from './bot/runner';
import { startScheduler } from './bot/scheduler';
import { loadConfig, type Config } from './config';
import { openDatabase } from './db/index';
import { createServer } from './http/server';

const SHUTDOWN_TIMEOUT_MS = 10_000;

function readConfig(): Config {
  try {
    return loadConfig(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Configuration error');
    process.exit(1);
  }
}

const config = readConfig();
const db = openDatabase(config.DATA_DIR, config.MIGRATIONS_DIR);
let runner: BotRunner | null = null;
let scheduler: ReturnType<typeof startScheduler> | null = null;

const server = await createServer({
  db,
  botToken: config.BOT_TOKEN,
  allowedUserIds: config.ALLOWED_USER_IDS,
  isBotHealthy: () => runner?.isHealthy() ?? false,
  webDir: config.WEB_DIR,
  logLevel: config.LOG_LEVEL,
});

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  server.log.info({ signal }, 'Shutting down');
  setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
  await Promise.all([runner?.stop(), scheduler?.stop()]);
  await server.close();
  db.close();
  process.exit(0);
}
process.on('SIGTERM', (signal) => void shutdown(signal));
process.on('SIGINT', (signal) => void shutdown(signal));

await server.listen({ host: config.HOST, port: config.PORT });
// The signal may have arrived while the server was starting.
if (!stopping) {
  const bot = createBot({
    token: config.BOT_TOKEN,
    allowedUserIds: config.ALLOWED_USER_IDS,
    appUrl: config.APP_URL,
    orm: db.orm,
    apiRoot: config.TELEGRAM_API_ROOT,
  });
  runner = runBot(bot, server.log, () => setupMenu(bot, config.APP_URL));
  scheduler = startScheduler(createDailySender(bot, db.orm, config.ALLOWED_USER_IDS, server.log));
}
