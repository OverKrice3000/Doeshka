import { HttpError } from 'grammy';
import type { Update } from 'grammy/types';
import { describe, expect, it } from 'vitest';
import { createBot, setMenuButton } from '../src/bot/bot';
import { describeBotError } from '../src/bot/runner';
import { TOKEN } from './helpers';

const APP_URL = 'https://example.test/doeshka/';

async function send(userId: number, update: 'start' | 'callback') {
  const bot = createBot({ token: TOKEN, allowedUserIds: new Set([42]), appUrl: APP_URL });
  bot.botInfo = { id: 1, is_bot: true, first_name: 'Доешка', username: 'doeshka_bot' } as typeof bot.botInfo;
  const calls: { method: string; payload: unknown }[] = [];
  bot.api.config.use((_prev, method, payload) => {
    calls.push({ method, payload });
    return Promise.resolve({ ok: true, result: true } as never);
  });

  const from = { id: userId, is_bot: false, first_name: 'Тест' };
  const updates = {
    start: {
      update_id: 1,
      message: {
        message_id: 1,
        date: 0,
        from,
        chat: { id: userId, type: 'private', first_name: 'Тест' },
        text: '/start',
        entities: [{ type: 'bot_command', offset: 0, length: 6 }],
      },
    },
    callback: { update_id: 2, callback_query: { id: 'c', from, chat_instance: 'i', data: 'x' } },
  };
  await bot.handleUpdate(updates[update] as Update);
  return calls;
}

describe('бот', () => {
  it('на /start присылает кнопку Mini App', async () => {
    const calls = await send(42, 'start');
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls[0])).toContain(`"web_app":{"url":"${APP_URL}"}`);
  });

  it('постороннему отказывает и не показывает ссылку', async () => {
    const calls = await send(7, 'start');
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls[0])).toContain('личный бот');
    expect(JSON.stringify(calls[0])).not.toContain(APP_URL);
  });

  it('постороннему отказывает и при нажатии кнопки', async () => {
    expect(await send(7, 'callback')).toMatchObject([
      { method: 'answerCallbackQuery', payload: { text: 'Нет доступа' } },
    ]);
  });

  it('ставит кнопку меню с адресом Mini App', async () => {
    const bot = createBot({ token: TOKEN, allowedUserIds: new Set([42]), appUrl: APP_URL });
    const calls: unknown[] = [];
    bot.api.config.use((_prev, method, payload) => {
      calls.push([method, payload]);
      return Promise.resolve({ ok: true, result: true } as never);
    });
    await setMenuButton(bot, APP_URL);
    expect(calls).toEqual([
      ['setChatMenuButton', { menu_button: { type: 'web_app', text: 'Доешка', web_app: { url: APP_URL } } }],
    ]);
  });

  it('описание ошибки сети не содержит токен', () => {
    const error = new HttpError('сбой', new Error(`request to https://api.telegram.org/bot${TOKEN}/getMe failed`));
    expect(JSON.stringify(describeBotError(error))).not.toContain(TOKEN);
  });
});
