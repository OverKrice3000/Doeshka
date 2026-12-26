import { z } from 'zod';

const configSchema = z.object({
  BOT_TOKEN: z.string().regex(/^\d+:[\w-]+$/, 'ожидается токен из BotFather'),
  ALLOWED_USER_IDS: z
    .string()
    .regex(/^\s*\d+\s*(,\s*\d+\s*)*$/, 'ожидаются числовые ID через запятую')
    .transform((value) => new Set(value.split(',').map(Number))),
  // Адрес всегда заканчивается слэшем: от него строятся относительные пути.
  APP_URL: z
    .url({ protocol: /^https$/, error: 'ожидается адрес https://…' })
    .transform((value) => (value.endsWith('/') ? value : `${value}/`)),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('127.0.0.1'),
  DATA_DIR: z.string().min(1).default('./data'),
  MIGRATIONS_DIR: z.string().min(1).default('./drizzle'),
  WEB_DIR: z.string().min(1).default('../web/dist'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  // Нужен для тестов с поддельным Telegram и для своего Bot API server.
  TELEGRAM_API_ROOT: z.url().default('https://api.telegram.org'),
});

export type Config = z.output<typeof configSchema>;

/** Значения в текст ошибки не попадают: среди них есть токен. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = configSchema.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.');
    return `${name}: ${env[name] ? issue.message : 'не задано'}`;
  });
  throw new Error(`Ошибка в переменных окружения:\n${problems.join('\n')}`);
}
