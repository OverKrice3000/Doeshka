import type { ApiErrorCode } from '@doeshka/core';

const STATUS = { bad_request: 400, not_found: 404, conflict: 409 } as const;

/** Ожидаемая ошибка. Её текст показывается пользователю. */
export class ServiceError extends Error {
  readonly statusCode: number;
  constructor(
    readonly code: Extract<ApiErrorCode, keyof typeof STATUS>,
    message: string,
  ) {
    super(message);
    this.statusCode = STATUS[code];
  }
}
