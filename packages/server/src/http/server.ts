import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { ApiError, ApiErrorCode } from '@doeshka/core';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import type { Db } from '../db/index';
import { ServiceError } from '../services/errors';
import { verifyInitData, type TelegramUser } from './init-data';
import { registerRoutes } from './routes';

declare module 'fastify' {
  interface FastifyRequest {
    user: TelegramUser | null;
  }
}

export interface ServerDeps {
  db: Db;
  botToken: string;
  allowedUserIds: ReadonlySet<number>;
  isBotHealthy: () => boolean;
  webDir: string;
  logLevel: string;
  now?: () => Date;
}

const apiError = (code: ApiErrorCode, message: string): ApiError => ({ error: { code, message } });

export async function createServer(deps: ServerDeps): Promise<FastifyInstance> {
  const now = deps.now ?? (() => new Date());
  const app = Fastify({ logger: { level: deps.logLevel } });

  app.get('/health', { logLevel: 'warn' }, (_request, reply) => {
    const ok = deps.db.ping() && deps.isBotHealthy();
    return reply
      .code(ok ? 200 : 503)
      .header('cache-control', 'no-store')
      .send({ status: ok ? 'ok' : 'error' });
  });

  app.setErrorHandler((error: FastifyError | ServiceError, request, reply) => {
    if (error instanceof ServiceError) {
      return reply.code(error.statusCode).send(apiError(error.code, error.message));
    }
    const status = error.statusCode ?? 500;
    if (status < 500) return reply.code(status).send(apiError('bad_request', 'Неверный запрос'));
    request.log.error({ err: error }, 'Request failed');
    return reply.code(500).send(apiError('internal', 'Внутренняя ошибка'));
  });

  await app.register(
    (api, _options, done) => {
      api.decorateRequest('user', null);

      api.addHook('onRequest', async (request, reply) => {
        void reply.header('cache-control', 'no-store');
        const [scheme, initData] = splitOnce(request.headers.authorization ?? '', ' ');
        const result =
          scheme === 'tma'
            ? verifyInitData(initData, deps.botToken, now())
            : ({ ok: false, reason: 'unauthorized' } as const);
        if (!result.ok) {
          const message = result.reason === 'expired' ? 'Сеанс устарел' : 'Нет данных авторизации Telegram';
          return reply.code(401).send(apiError(result.reason, message));
        }
        if (!deps.allowedUserIds.has(result.user.id)) {
          request.log.warn({ userId: result.user.id }, 'Access denied: the user is not in the allowlist');
          return reply.code(403).send(apiError('forbidden', 'Нет доступа'));
        }
        request.user = result.user;
      });

      registerRoutes(api, deps.db.orm, now);

      // Without this route, unknown /api paths would reach the static file handler and bypass the access check.
      api.all('/*', (_request, reply) => reply.code(404).send(apiError('not_found', 'Не найдено')));
      done();
    },
    { prefix: '/api' },
  );

  const webDir = resolve(deps.webDir);
  if (existsSync(webDir)) {
    const assetsDir = webDir + sep + 'assets' + sep;
    await app.register(fastifyStatic, {
      root: webDir,
      cacheControl: false,
      setHeaders: (reply, path) => {
        // File names in assets contain a hash; everything else is revalidated on every open.
        reply.header('cache-control', path.startsWith(assetsDir) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  } else {
    app.log.warn('The frontend is not built, serving only the API');
  }

  return app;
}

function splitOnce(value: string, separator: string): [string, string] {
  const index = value.indexOf(separator);
  return index < 0 ? [value, ''] : [value.slice(0, index), value.slice(index + 1)];
}
