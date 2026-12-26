import { HttpError } from 'grammy';
import type { Update } from 'grammy/types';
import { describe, expect, it } from 'vitest';
import { setupMenu } from '../src/bot/bot';
import { describeBotError } from '../src/bot/errors';
import { APP_URL, setupBot, TOKEN } from './helpers';

async function send(userId: number, update: 'start' | 'callback') {
  const { bot, calls } = setupBot();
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

  it('ставит кнопку меню с адресом Mini App и список команд', async () => {
    const { bot, calls } = setupBot();
    await setupMenu(bot, APP_URL);
    expect(calls).toMatchObject([
      {
        method: 'setChatMenuButton',
        payload: { menu_button: { type: 'web_app', text: 'Доешка', web_app: { url: APP_URL } } },
      },
      { method: 'setMyCommands', payload: { commands: [{ command: 'today' }, { command: 'cook' }, { command: 'start' }] } },
    ]);
  });

  it('описание ошибки сети не содержит токен', () => {
    const error = new HttpError('сбой', new Error(`request to https://api.telegram.org/bot${TOKEN}/getMe failed`));
    expect(JSON.stringify(describeBotError(error))).not.toContain(TOKEN);
  });
});
