import { Bot, InlineKeyboard } from 'grammy';
import type { Orm } from '../db/index';
import { registerCook } from './cook';
import { registerDigest } from './digest';

export interface BotDeps {
  token: string;
  allowedUserIds: ReadonlySet<number>;
  appUrl: string;
  orm: Orm;
  apiRoot?: string;
  now?: () => Date;
}

export function createBot(deps: BotDeps): Bot {
  const bot = new Bot(deps.token, deps.apiRoot ? { client: { apiRoot: deps.apiRoot } } : {});

  // The allowlist comes first, so it applies to every message and button press.
  bot.use(async (ctx, next) => {
    if (ctx.from && deps.allowedUserIds.has(ctx.from.id)) return next();
    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery({ text: 'Нет доступа' });
    } else if (ctx.message && ctx.chat?.type === 'private') {
      await ctx.reply(`Это личный бот, доступа к нему у вас нет.\nВаш Telegram ID: ${ctx.from?.id}`);
    }
  });

  bot.chatType('private').command('start', (ctx) =>
    ctx.reply(
      'Привет! Это Доешка.\n\nЗдесь видно, что куплено, до какого числа это нужно съесть и что из этого приготовить.',
      { reply_markup: new InlineKeyboard().webApp('Открыть Доешку', deps.appUrl) },
    ),
  );

  const now = deps.now ?? (() => new Date());
  registerCook(bot, deps.orm, deps.appUrl, now);
  // Last, because it also answers unknown buttons.
  registerDigest(bot, deps.orm, now);

  return bot;
}

/** The menu button next to the input field and the command list. Telegram stores them, so setting them again is harmless. */
export async function setupMenu(bot: Bot, appUrl: string): Promise<void> {
  await bot.api.setChatMenuButton({
    menu_button: { type: 'web_app', text: 'Доешка', web_app: { url: appUrl } },
  });
  await bot.api.setMyCommands([
    { command: 'today', description: 'Что пора съесть' },
    { command: 'cook', description: 'Что приготовить' },
    { command: 'start', description: 'Открыть Доешку' },
  ]);
}
