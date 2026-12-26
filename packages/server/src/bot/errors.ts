import { GrammyError } from 'grammy';

/**
 * В ошибках сети grammY хранит исходную ошибку, а в ней бывает адрес запроса с токеном.
 * Поэтому в лог идут только эти поля, а не объект целиком.
 */
export function describeBotError(error: unknown): Record<string, unknown> {
  if (error instanceof GrammyError) {
    return { name: error.name, method: error.method, code: error.error_code, description: error.description };
  }
  return { name: error instanceof Error ? error.name : 'UnknownError' };
}
