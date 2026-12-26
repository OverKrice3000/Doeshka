import { diffDays, type IsoDate } from './dates';

/** SQLite не умеет сравнивать кириллицу без учёта регистра, поэтому поиск идёт по этой форме. */
export const normalizeName = (name: string): string =>
  name.normalize('NFC').toLowerCase().replaceAll('ё', 'е').trim().replace(/\s+/g, ' ');

/** plural(5, ['день', 'дня', 'дней']) → «дней» */
export function plural(count: number, [one, few, many]: readonly [string, string, string]): string {
  const n = Math.abs(count);
  const last = n % 10;
  const lastTwo = n % 100;
  if (last === 1 && lastTwo !== 11) return one;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return few;
  return many;
}

/** 1.5 → «1,5». Округляет до тысячных, чтобы сумма 0,1 и 0,2 не превратилась в 0,30000000000000004. */
export const formatNumber = (value: number): string => String(Math.round(value * 1000) / 1000).replace('.', ',');

export const formatDays = (count: number): string => `${count} ${plural(count, ['день', 'дня', 'дней'])}`;

/** 90 → «1 ч 30 мин» */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 && `${hours} ч`, (rest > 0 || hours === 0) && `${rest} мин`].filter(Boolean).join(' ');
}

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** Год нужен, только если дата далеко: 1 января в конце декабря понятно и без него. */
export function formatDate(date: IsoDate, today: IsoDate): string {
  const [year, month, day] = date.split('-');
  const text = `${Number(day)} ${MONTHS[Number(month) - 1]}`;
  const isNear = year === today.slice(0, 4) || Math.abs(diffDays(today, date)) <= 180;
  return isNear ? text : `${text} ${year}`;
}
