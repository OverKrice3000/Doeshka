import {
  EXPIRY_STATE_LABELS,
  EXPIRY_STATES,
  formatDate,
  formatDays,
  isSnoozed,
  type IsoDate,
  type Lot,
  type LotList,
} from '@doeshka/core';
import { InlineKeyboard } from 'grammy';

export const PAGE_SIZE = 10;

/** Short codes: callback_data is limited to 64 bytes. */
export const ACTIONS = { e: 'eaten', d: 'discarded', s: 'snooze', r: 'restore' } as const;
type ActionCode = keyof typeof ACTIONS;

export const LOT_BUTTON = /^([edsr]):(\d+):(\d+)$/;
export const COOK_BUTTON = 'c';
export const PAGE_BUTTON = /^p:(\d+)$/;

export const escapeHtml = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** What has been done with the lot. null: it still needs a decision. */
export function doneText(lot: Lot, today: IsoDate): { icon: string; text: string } | null {
  if (lot.status === 'eaten') return { icon: '✅', text: 'съедено' };
  if (lot.status === 'discarded') return { icon: '🗑', text: 'выброшено' };
  if (isSnoozed(lot, today) && lot.snoozedUntil) {
    return { icon: '⏰', text: `напомню ${formatDate(lot.snoozedUntil, today)}` };
  }
  return null;
}

function deadline(lot: Lot, today: IsoDate): string {
  switch (lot.state) {
    case 'expired':
      return `срок вышел ${formatDate(lot.hardExpiry, today)}`;
    case 'today':
      return `срок ${formatDate(lot.hardExpiry, today)}`;
    default:
      return `до ${formatDate(lot.useBy, today)}, ${formatDays(lot.daysLeft)}`;
  }
}

function line(lot: Lot, today: IsoDate): string {
  const name = escapeHtml([lot.product.name, lot.note].filter(Boolean).join(' '));
  const done = doneText(lot, today);
  return done ? `${done.icon} <s>${name}</s> — ${done.text}` : `• ${name} — ${deadline(lot, today)}`;
}

/** The digest message. It is rendered again after every press, so it depends only on the lots and the page. */
export function renderDigest({ today, items }: LotList, requestedPage = 0): { text: string; keyboard: InlineKeyboard } {
  const lastPage = Math.max(Math.ceil(items.length / PAGE_SIZE) - 1, 0);
  const page = Math.min(requestedPage, lastPage);
  const start = page * PAGE_SIZE;
  const groups = EXPIRY_STATES.map((state) => ({
    title: EXPIRY_STATE_LABELS[state],
    lots: items.slice(start, start + PAGE_SIZE).filter((lot) => lot.state === state),
  })).filter((group) => group.lots.length > 0);

  // Buttons follow the order of the text lines.
  const visible = groups.flatMap((group) => group.lots);
  const keyboard = new InlineKeyboard();
  const data = (code: ActionCode, lot: Lot) => `${code}:${lot.id}:${page}`;
  for (const lot of visible) {
    // Two packages of the same product are told apart by date.
    const isRepeated = visible.some((other) => other.id !== lot.id && other.product.id === lot.product.id);
    const label = isRepeated ? `${lot.product.name}, ${formatDate(lot.hardExpiry, today)}` : lot.product.name;
    if (doneText(lot, today)) {
      keyboard.text(`↩️ Вернуть: ${label}`, data('r', lot)).row();
    } else {
      keyboard.text(`✅ ${label}`, data('e', lot)).text('🗑', data('d', lot)).text('⏰', data('s', lot)).row();
    }
  }
  if (page > 0) keyboard.text('← Назад', `p:${page - 1}`);
  const rest = items.length - start - PAGE_SIZE;
  if (rest > 0) keyboard.text(`Ещё ${rest}`, `p:${page + 1}`);
  keyboard.row().text('🍳 Что приготовить', COOK_BUTTON);

  const sections = groups.map((group) => [`<b>${group.title}</b>`, ...group.lots.map((lot) => line(lot, today))].join('\n'));
  return {
    text: [...sections, '✅ съел · 🗑 выбросил · ⏰ напомнить завтра'].join('\n\n'),
    // Two row() calls in a row leave an empty row between them.
    keyboard: new InlineKeyboard(keyboard.inline_keyboard.filter((row) => row.length > 0)),
  };
}
