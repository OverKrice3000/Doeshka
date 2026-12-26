import { GrammyError } from 'grammy';

/**
 * grammY network errors keep the original error, which may contain the request URL with the token.
 * So only these fields are logged, never the whole object.
 */
export function describeBotError(error: unknown): Record<string, unknown> {
  if (error instanceof GrammyError) {
    return { name: error.name, method: error.method, code: error.error_code, description: error.description };
  }
  return { name: error instanceof Error ? error.name : 'UnknownError' };
}
