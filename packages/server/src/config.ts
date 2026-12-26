import { z } from 'zod';

const configSchema = z.object({
  BOT_TOKEN: z.string().regex(/^\d+:[\w-]+$/, 'expected a token from BotFather'),
  ALLOWED_USER_IDS: z
    .string()
    .regex(/^\s*\d+\s*(,\s*\d+\s*)*$/, 'expected numeric IDs separated by commas')
    .transform((value) => new Set(value.split(',').map(Number))),
  // The URL always ends with a slash: relative paths are resolved against it.
  APP_URL: z
    .url({ protocol: /^https$/, error: 'expected an https://… URL' })
    .transform((value) => (value.endsWith('/') ? value : `${value}/`)),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('127.0.0.1'),
  DATA_DIR: z.string().min(1).default('./data'),
  MIGRATIONS_DIR: z.string().min(1).default('./drizzle'),
  WEB_DIR: z.string().min(1).default('../web/dist'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  // For tests with a fake Telegram and for a self-hosted Bot API server.
  TELEGRAM_API_ROOT: z.url().default('https://api.telegram.org'),
});

export type Config = z.output<typeof configSchema>;

/** Values never get into the error message: one of them is the token. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = configSchema.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.');
    return `${name}: ${env[name] ? issue.message : 'not set'}`;
  });
  throw new Error(`Invalid environment variables:\n${problems.join('\n')}`);
}
