import { DEFAULT_SETTINGS } from '@doeshka/core';
import { describe, expect, it } from 'vitest';
import { setup, signInitData } from './helpers';

describe('/health', () => {
  it('отвечает ok без авторизации и без подробностей', async () => {
    const { get } = await setup();
    const response = await get('/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('отвечает 503, если бот не работает', async () => {
    const { get } = await setup({ botHealthy: false });
    expect((await get('/health')).statusCode).toBe(503);
  });

  it('отвечает 503, если база недоступна', async () => {
    const { db, get } = await setup();
    db.close();
    expect((await get('/health')).statusCode).toBe(503);
  });
});

describe('/api', () => {
  it('пускает пользователя из белого списка', async () => {
    const { get } = await setup();
    const response = await get('/api/settings', signInitData());
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(DEFAULT_SETTINGS);
  });

  it('отказывает постороннему с верной подписью', async () => {
    const { get } = await setup();
    const response = await get('/api/settings', signInitData({ user: JSON.stringify({ id: 7, first_name: 'X' }) }));
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ error: { code: 'forbidden' } });
  });

  it('отказывает без авторизации, в том числе на неизвестных адресах', async () => {
    const { get } = await setup();
    expect((await get('/api/settings')).statusCode).toBe(401);
    expect((await get('/api/settings', 'hash=bad')).statusCode).toBe(401);
    expect((await get('/api/nope')).statusCode).toBe(401);
    expect((await get('/api/nope', signInitData())).statusCode).toBe(404);
  });

  it('сообщает об устаревшем сеансе отдельным кодом', async () => {
    const { get } = await setup();
    const response = await get('/api/settings', signInitData({ auth_date: '1700000000' }));
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: { code: 'expired' } });
  });
});

describe('фронтенд', () => {
  it('index.html не кешируется, файлы с хешем кешируются надолго', async () => {
    const { get } = await setup();
    const index = await get('/');
    expect(index.body).toContain('Доешка');
    expect(index.headers['cache-control']).toBe('no-cache');
    expect((await get('/assets/app-abc.js')).headers['cache-control']).toContain('immutable');
  });
});
