import { DEFAULT_SETTINGS } from '@doeshka/core';
import { describe, expect, it } from 'vitest';
import { setup, signInitData } from './helpers';

describe('/health', () => {
  it('answers ok without authorization and without details', async () => {
    const { get } = await setup();
    const response = await get('/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('answers 503 if the bot is not running', async () => {
    const { get } = await setup({ botHealthy: false });
    expect((await get('/health')).statusCode).toBe(503);
  });

  it('answers 503 if the database is unavailable', async () => {
    const { db, get } = await setup();
    db.close();
    expect((await get('/health')).statusCode).toBe(503);
  });
});

describe('/api', () => {
  it('lets in a user from the allowlist', async () => {
    const { get } = await setup();
    const response = await get('/api/settings', signInitData());
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(DEFAULT_SETTINGS);
  });

  it('refuses a stranger with a valid signature', async () => {
    const { get } = await setup();
    const response = await get('/api/settings', signInitData({ user: JSON.stringify({ id: 7, first_name: 'X' }) }));
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ error: { code: 'forbidden' } });
  });

  it('refuses requests without authorization, including unknown paths', async () => {
    const { get } = await setup();
    expect((await get('/api/settings')).statusCode).toBe(401);
    expect((await get('/api/settings', 'hash=bad')).statusCode).toBe(401);
    expect((await get('/api/nope')).statusCode).toBe(401);
    expect((await get('/api/nope', signInitData())).statusCode).toBe(404);
  });

  it('reports an expired session with its own code', async () => {
    const { get } = await setup();
    const response = await get('/api/settings', signInitData({ auth_date: '1700000000' }));
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: { code: 'expired' } });
  });
});

describe('frontend', () => {
  it('index.html is not cached, hashed files are cached for a long time', async () => {
    const { get } = await setup();
    const index = await get('/');
    expect(index.body).toContain('Доешка');
    expect(index.headers['cache-control']).toBe('no-cache');
    expect((await get('/assets/app-abc.js')).headers['cache-control']).toContain('immutable');
  });
});
