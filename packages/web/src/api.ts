import { apiErrorSchema, settingsSchema, type ApiErrorCode, type Settings } from '@doeshka/core';
import type { z } from 'zod';
import { webApp } from './telegram';

const TIMEOUT_MS = 15_000;

export class RequestError extends Error {
  constructor(readonly code: ApiErrorCode | 'network') {
    super(code);
  }
}

async function request<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  let response: Response;
  let body: unknown;
  try {
    // Адрес строится от страницы: приложение может лежать на любой подстранице.
    response = await fetch(new URL(`api/${path}`, document.baseURI), {
      headers: { authorization: `tma ${webApp?.initData ?? ''}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await response.json();
  } catch {
    throw new RequestError('network');
  }
  if (!response.ok) throw new RequestError(apiErrorSchema.safeParse(body).data?.error.code ?? 'network');
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new RequestError('internal');
  return parsed.data;
}

export const getSettings = (): Promise<Settings> => request('settings', settingsSchema);
