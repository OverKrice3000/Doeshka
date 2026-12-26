import { Bot, InlineKeyboard } from 'grammy';

export interface BotDeps {
  token: string;
  allowedUserIds: ReadonlySet<number>;
  appUrl: string;
  apiRoot?: string;
}

export function createBot(deps: BotDeps): Bot {
  const bot = new Bot(deps.token, deps.apiRoot ? { client: { apiRoot: deps.apiRoot } } : {});

  // Белый список стоит первым, поэтому действует на все сообщения и нажатия.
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

  return bot;
}

/** Кнопка меню слева от поля ввода. Telegram хранит её у себя, повторная установка безвредна. */
export async function setMenuButton(bot: Bot, appUrl: string): Promise<void> {
  await bot.api.setChatMenuButton({
    menu_button: { type: 'web_app', text: 'Доешка', web_app: { url: appUrl } },
  });
}
