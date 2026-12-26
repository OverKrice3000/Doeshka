import { addDays, type Lot } from '@doeshka/core';
import type { FastifyBaseLogger } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { createDailySender } from '../src/bot/digest';
import { startScheduler } from '../src/bot/scheduler';
import { createRecipe } from '../src/services/recipes';
import { closeLot, createLot, getLots, updateLot } from '../src/services/lots';
import { updateSettings } from '../src/services/settings';
import { setupBot } from './helpers';

// Сводка в 10:00 по Еревану, это 06:00 UTC.
const TODAY = '2026-12-26';
const at = (date: string, utcTime = '06:00') => new Date(`${date}T${utcTime}:00Z`);

interface Button {
  text: string;
  callback_data: string;
}

function setup(userIds = [42]) {
  const env = setupBot();
  const { db, bot, clock, calls } = env;
  clock.now = at(TODAY);
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const newSender = () =>
    createDailySender(bot, db.orm, new Set(userIds), log as unknown as FastifyBaseLogger, () => clock.now);

  /** Срок «съесть до» наступает через daysLeft дней, настоящий — ещё через день. */
  const add = (name: string, daysLeft: number): Lot =>
    createLot(
      db.orm,
      {
        product: { name, category: 'other' },
        note: '',
        quantity: 1,
        unit: 'pcs',
        place: 'fridge',
        purchasedOn: '2026-12-16',
        expiresOn: addDays(TODAY, daysLeft + 1),
      },
      clock.now,
    );
  const press = (data: string, messageId = 101, userId = 42) =>
    bot.handleUpdate({
      update_id: 1,
      callback_query: {
        id: 'c',
        from: { id: userId, is_bot: false, first_name: 'Тест' },
        chat_instance: 'i',
        data,
        message: { message_id: messageId, date: 0, chat: { id: userId, type: 'private', first_name: 'Тест' }, text: 'x' },
      },
    });
  const command = (text: string) =>
    bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: 0,
        from: { id: 42, is_bot: false, first_name: 'Тест' },
        chat: { id: 42, type: 'private', first_name: 'Тест' },
        text,
        entities: [{ type: 'bot_command', offset: 0, length: text.length }],
      },
    });

  const sent = () => calls.filter((call) => call.method === 'sendMessage');
  const last = (method: string) => calls.findLast((call) => call.method === method)?.payload;
  const textOf = (method: string) => String(last(method)?.text);
  const buttons = (method: string) =>
    (last(method)?.reply_markup as { inline_keyboard: Button[][] }).inline_keyboard;
  const lot = (id: number) => getLots(db.orm, [id], clock.now).items[0];
  return { ...env, log, newSender, tick: newSender(), add, press, command, sent, textOf, buttons, lot };
}

describe('ежедневная сводка', () => {
  it('приходит в назначенное время один раз в день, в том числе после перезапуска', async () => {
    const { clock, add, tick, newSender, sent } = setup();
    add('Молоко', 0);
    clock.now = at(TODAY, '05:59');
    await tick();
    expect(sent()).toHaveLength(0);
    clock.now = at(TODAY, '06:00');
    await tick();
    await tick();
    await newSender()();
    expect(sent()).toHaveLength(1);
  });

  it('если сервер был выключен, приходит после запуска в тот же день', async () => {
    const { clock, add, tick, sent } = setup();
    add('Молоко', 0);
    clock.now = at(TODAY, '15:20');
    await tick();
    expect(sent()).toHaveLength(1);
  });

  it('собирает всё в одно сообщение по группам и экранирует разметку', async () => {
    const { add, tick, sent, textOf, buttons } = setup();
    add('Сыр <b>', 2);
    add('Рис', 9);
    const milk = add('Молоко', 0);
    add('Творог', -3);
    await tick();
    expect(sent()).toHaveLength(1);
    expect(textOf('sendMessage')).toBe(
      [
        '<b>Срок вышел</b>\n• Творог — срок вышел 24 дек',
        '<b>Съесть сегодня</b>\n• Молоко — срок 27 дек',
        '<b>Скоро</b>\n• Сыр &lt;b&gt; — до 28 дек, 2 дня',
        '✅ съел · 🗑 выбросил · ⏰ напомнить завтра',
      ].join('\n\n'),
    );
    expect(buttons('sendMessage').at(-1)).toEqual([{ text: '🍳 Что приготовить', callback_data: 'c' }]);
    expect(buttons('sendMessage')[1]).toEqual([
      { text: '✅ Молоко', callback_data: `e:${milk.id}:0` },
      { text: '🗑', callback_data: `d:${milk.id}:0` },
      { text: '⏰', callback_data: `s:${milk.id}:0` },
    ]);
  });

  it('«скоро», «завтра» и «срок вышел» приходят один раз, «сегодня» — каждый день', async () => {
    const { clock, add, tick, sent } = setup();
    add('Молоко', 3); // съесть до 29-го, срок 30-го
    const days: string[] = [];
    for (let day = 0; day < 9; day++) {
      const date = addDays(TODAY, day);
      clock.now = at(date);
      const before = sent().length;
      await tick();
      if (sent().length > before) days.push(date);
    }
    expect(days).toEqual(['2026-12-26', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  });

  it('без срочного молчит весь день, даже если срочное добавили позже', async () => {
    const { clock, add, tick, sent } = setup();
    await tick();
    add('Молоко', 0);
    clock.now = at(TODAY, '12:00');
    await tick();
    expect(sent()).toHaveLength(0);
    clock.now = at('2026-12-27');
    await tick();
    expect(sent()).toHaveLength(1);
  });

  it('после исправления срока напоминает заново', async () => {
    const { db, clock, add, tick, sent } = setup();
    const milk = add('Молоко', 2);
    await tick();
    updateLot(db.orm, milk.id, { expiresOn: '2027-01-10' }, clock.now);
    clock.now = at('2027-01-06'); // запас 3 дня, съесть до 7-го
    updateLot(db.orm, milk.id, { expiresOn: '2027-01-11' }, clock.now);
    await tick();
    expect(sent()).toHaveLength(2);
  });

  it('берёт время и пояс из настроек', async () => {
    const { db, clock, add, tick, sent } = setup();
    add('Молоко', 0);
    updateSettings(db.orm, { timezone: 'Europe/Berlin', digestTime: '18:30' });
    clock.now = at(TODAY, '17:29');
    await tick();
    expect(sent()).toHaveLength(0);
    clock.now = at(TODAY, '17:30');
    await tick();
    expect(sent()).toHaveLength(1);
  });

  it('403 у одного не мешает остальным и не повторяется каждую минуту', async () => {
    const { clock, add, tick, sent, respond, log } = setup([42, 43]);
    add('Молоко', 2);
    respond.next = ({ payload }) =>
      payload.chat_id === 42 ? { ok: false, error_code: 403, description: 'Forbidden' } : undefined;
    await tick();
    await tick();
    expect(sent().map((call) => call.payload.chat_id)).toEqual([42, 43]);
    expect(log.warn).toHaveBeenCalledTimes(1);
    // Напоминание не считается отправленным и приходит на следующий день.
    respond.next = null;
    clock.now = at('2026-12-27', '06:00');
    await tick();
    expect(sent().filter((call) => call.payload.chat_id === 42)).toHaveLength(2);
  });

  it('после 429 ждёт столько, сколько просит Telegram', async () => {
    const { clock, add, tick, sent, respond } = setup();
    add('Молоко', 0);
    respond.next = () => ({ ok: false, error_code: 429, description: 'Too Many', parameters: { retry_after: 90 } });
    await tick();
    respond.next = null;
    clock.now = at(TODAY, '06:01');
    await tick();
    expect(sent()).toHaveLength(1);
    clock.now = at(TODAY, '06:02');
    await tick();
    await tick();
    expect(sent()).toHaveLength(2);
  });

  it('после сбоя Telegram пробует снова', async () => {
    const { add, tick, sent, respond } = setup();
    add('Молоко', 0);
    respond.next = () => ({ ok: false, error_code: 502, description: 'Bad Gateway' });
    await tick();
    respond.next = null;
    await tick();
    await tick();
    expect(sent()).toHaveLength(2);
  });
});

describe('кнопки сводки', () => {
  it('«Съел» убирает покупку, двойное нажатие ничего не ломает', async () => {
    const { add, tick, press, lot, textOf, buttons, respond } = setup();
    const milk = add('Молоко', 0);
    add('Сыр', 1);
    await tick();
    await press(`e:${milk.id}:0`);
    expect(lot(milk.id)?.status).toBe('eaten');
    expect(textOf('answerCallbackQuery')).toBe('Молоко: съедено');
    expect(textOf('editMessageText')).toContain('✅ <s>Молоко</s> — съедено');
    expect(buttons('editMessageText')[0]).toEqual([{ text: '↩️ Вернуть: Молоко', callback_data: `r:${milk.id}:0` }]);

    respond.next = ({ method }) =>
      method === 'editMessageText'
        ? { ok: false, error_code: 400, description: 'Bad Request: message is not modified' }
        : undefined;
    await press(`e:${milk.id}:0`);
    await press(`d:${milk.id}:0`);
    expect(lot(milk.id)?.status).toBe('eaten');
    expect(textOf('answerCallbackQuery')).toBe('Молоко: съедено');
  });

  it('«Вернуть» отменяет и съеденное, и отложенное', async () => {
    const { add, tick, press, lot, textOf } = setup();
    const milk = add('Молоко', 0);
    await tick();
    await press(`d:${milk.id}:0`);
    await press(`r:${milk.id}:0`);
    expect(lot(milk.id)?.status).toBe('active');
    expect(textOf('answerCallbackQuery')).toBe('Молоко: снова в запасах');
    await press(`s:${milk.id}:0`);
    expect(textOf('editMessageText')).toContain('⏰ <s>Молоко</s> — напомню 27 дек');
    await press(`r:${milk.id}:0`);
    expect(lot(milk.id)?.snoozedUntil).toBeNull();
  });

  it('отложенное приходит завтра, даже если такое напоминание уже было', async () => {
    const { clock, add, tick, press, sent } = setup();
    const milk = add('Молоко', 3);
    await tick();
    await press(`s:${milk.id}:0`);
    clock.now = at('2026-12-27');
    await tick();
    expect(sent()).toHaveLength(2);
  });

  it('у второго человека видно, что продукт уже обработан', async () => {
    const { db, clock, add, tick, press, textOf } = setup([42, 43]);
    const milk = add('Молоко', 0);
    await tick();
    closeLot(db.orm, milk.id, { status: 'discarded' }, clock.now);
    await press(`e:${milk.id}:0`, 102, 43);
    expect(textOf('answerCallbackQuery')).toBe('Молоко: выброшено');
    expect(textOf('editMessageText')).toContain('🗑 <s>Молоко</s> — выброшено');
  });

  it('действие сохраняется, даже если на нажатие уже нельзя ответить', async () => {
    const { add, tick, press, lot, calls, respond } = setup();
    const milk = add('Молоко', 0);
    await tick();
    respond.next = ({ method }) =>
      method === 'answerCallbackQuery'
        ? { ok: false, error_code: 400, description: 'Bad Request: query is too old' }
        : undefined;
    await press(`e:${milk.id}:0`);
    expect(lot(milk.id)?.status).toBe('eaten');
    expect(calls.at(-1)?.method).toBe('editMessageText');
  });

  it('показывает по 10 продуктов и остаётся на странице после нажатия', async () => {
    const { add, tick, press, buttons, textOf } = setup();
    const ids = Array.from({ length: 13 }, (_, index) => add(`Продукт ${index + 10}`, 0).id);
    await tick();
    expect(buttons('sendMessage')).toHaveLength(12);
    expect(buttons('sendMessage').at(-2)).toEqual([{ text: 'Ещё 3', callback_data: 'p:1' }]);
    await press('p:1');
    expect(buttons('editMessageText')).toHaveLength(5);
    expect(buttons('editMessageText').at(-2)).toEqual([{ text: '← Назад', callback_data: 'p:0' }]);
    await press(`e:${ids[12]}:1`);
    expect(textOf('editMessageText')).toContain('✅ <s>Продукт 22</s>');
    expect(buttons('editMessageText')).toHaveLength(5);
  });

  it('две упаковки одного продукта различаются датой', async () => {
    const { add, tick, buttons } = setup();
    add('Молоко', 0);
    add('Молоко', 1);
    await tick();
    expect(buttons('sendMessage').slice(0, 2).map((row) => row[0]?.text)).toEqual([
      '✅ Молоко, 27 дек',
      '✅ Молоко, 28 дек',
    ]);
  });

  it('неизвестная кнопка, сообщение и покупка получают понятный ответ', async () => {
    const { add, press, lot, textOf } = setup();
    const milk = add('Молоко', 0);
    await press('x');
    expect(textOf('answerCallbackQuery')).toContain('Кнопка устарела');
    await press('e:999:0');
    expect(textOf('answerCallbackQuery')).toContain('Покупка не найдена');
    await press(`e:${milk.id}:0`, 555);
    expect(lot(milk.id)?.status).toBe('eaten');
    expect(textOf('answerCallbackQuery')).toBe('Молоко: съедено\nСообщение устарело, отправьте /today.');
  });
});

describe('/today', () => {
  it('показывает всё срочное и не мешает ежедневной сводке', async () => {
    const { clock, add, tick, command, press, sent, textOf, lot } = setup();
    const milk = add('Молоко', 2);
    clock.now = at(TODAY, '05:00');
    await command('/today');
    expect(textOf('sendMessage')).toContain('Молоко — до 28 дек, 2 дня');
    clock.now = at(TODAY, '06:00');
    await tick();
    expect(sent()).toHaveLength(2);
    await command('/today');
    expect(sent()).toHaveLength(3);
    await press(`e:${milk.id}:0`, 103);
    expect(lot(milk.id)?.status).toBe('eaten');
    await command('/today');
    expect(textOf('sendMessage')).toBe('Сегодня ничего срочного.');
  });
});

describe('что приготовить', () => {
  const addRecipe = ({ db, clock }: ReturnType<typeof setup>, title: string, names: string[], cookMinutes: number | null = null) =>
    createRecipe(
      db.orm,
      {
        title,
        instructions: '',
        servings: null,
        cookMinutes,
        sourceUrl: null,
        ingredients: names.map((name) => ({
          product: { name, category: 'other' as const },
          quantity: null,
          unit: 'pcs' as const,
          isOptional: false,
        })),
      },
      clock.now,
    );

  it('/cook показывает причину и открывает рецепт в приложении', async () => {
    const env = setup();
    env.add('Сметана', 2);
    env.add('Курица', 1);
    env.add('Творог', -3);
    const { id } = addRecipe(env, 'Курица <в> сметане', ['Сметана', 'Курица', 'Рис'], 75);
    addRecipe(env, 'Сырники', ['Творог']);
    await env.command('/cook');
    expect(env.textOf('sendMessage')).toBe(
      '<b>Что приготовить</b>\n\n1. <b>Курица &lt;в&gt; сметане</b>, 1 ч 15 мин\nСпасёт: курица, сметана\nНе хватает: рис',
    );
    expect(env.buttons('sendMessage')).toEqual([
      [{ text: 'Курица <в> сметане', web_app: { url: `https://example.test/doeshka/?recipe=${id}` } }],
    ]);
  });

  it('кнопка в сводке присылает советы отдельным сообщением', async () => {
    const env = setup();
    env.add('Молоко', 0);
    addRecipe(env, 'Каша', ['Молоко']);
    await env.tick();
    await env.press('c');
    expect(env.sent()).toHaveLength(2);
    expect(env.textOf('sendMessage')).toContain('Спасёт: молоко\nВсё есть');
    expect(env.calls.at(-1)?.method).toBe('answerCallbackQuery');
    expect(env.calls.some((call) => call.method === 'editMessageText')).toBe(false);
  });

  it('когда советовать нечего, объясняет почему', async () => {
    const env = setup();
    env.add('Молоко', 0);
    await env.command('/cook');
    expect(env.textOf('sendMessage')).toContain('Рецептов пока нет');
    addRecipe(env, 'Плов', ['Рис']);
    await env.command('/cook');
    expect(env.textOf('sendMessage')).toContain('нет таких');
    await env.press('c');
    expect(env.sent()).toHaveLength(2);
    expect(env.textOf('answerCallbackQuery')).toContain('нет таких');
  });
});

it('планировщик не накладывает запуски и дожидается начатого', async () => {
  let running = 0;
  let finished = 0;
  const scheduler = startScheduler(async () => {
    expect(++running).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running--;
    finished++;
  }, 1);
  await vi.waitFor(() => expect(finished).toBeGreaterThan(1));
  await scheduler.stop();
  expect(running).toBe(0);
});
