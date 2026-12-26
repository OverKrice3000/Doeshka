import { adviseRecipes, formatMinutes, missingShortText, rescuedText, type Advice, type Recipe } from '@doeshka/core';
import { InlineKeyboard, type Bot } from 'grammy';
import type { Orm } from '../db/index';
import { listRecipes } from '../services/recipes';
import { COOK_BUTTON, escapeHtml } from './digest-view';

const NO_RECIPES = 'Рецептов пока нет. Добавьте их в Доешке на вкладке «Рецепты».';
const NO_ADVICE = 'Среди ваших рецептов нет таких, куда пошло бы то, что скоро закончится.';

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function describe({ recipe, rescued, missing }: Advice<Recipe>, index: number): string {
  const time = recipe.cookMinutes === null ? '' : `, ${formatMinutes(recipe.cookMinutes)}`;
  return [
    `${index + 1}. <b>${escapeHtml(recipe.title)}</b>${time}`,
    escapeHtml(capitalize(rescuedText({ rescued }))),
    escapeHtml(capitalize(missingShortText(missing))),
  ].join('\n');
}

function renderAdvice(orm: Orm, appUrl: string, now: Date): { text: string; keyboard: InlineKeyboard } | { empty: string } {
  const { items } = listRecipes(orm, now);
  const advice = adviseRecipes(items);
  if (advice.length === 0) return { empty: items.length === 0 ? NO_RECIPES : NO_ADVICE };
  const rows = advice.map(({ recipe }) => {
    const url = new URL(appUrl);
    url.searchParams.set('recipe', String(recipe.id));
    return [InlineKeyboard.webApp(recipe.title, url.href)];
  });
  return {
    text: ['<b>Что приготовить</b>', ...advice.map(describe)].join('\n\n'),
    keyboard: InlineKeyboard.from(rows),
  };
}

/** The /cook command and the "Что приготовить" button below a digest. */
export function registerCook(bot: Bot, orm: Orm, appUrl: string, now: () => Date): void {
  bot.chatType('private').command('cook', async (ctx) => {
    const view = renderAdvice(orm, appUrl, now());
    if ('empty' in view) await ctx.reply(view.empty);
    else await ctx.reply(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
  });

  bot.chatType('private').callbackQuery(COOK_BUTTON, async (ctx) => {
    const view = renderAdvice(orm, appUrl, now());
    if ('empty' in view) {
      await ctx.answerCallbackQuery({ text: view.empty, show_alert: true });
      return;
    }
    await ctx.reply(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
    await ctx.answerCallbackQuery();
  });
}
