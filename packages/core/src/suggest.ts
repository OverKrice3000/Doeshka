import { normalizeName } from './text';

const MAX_OPTIONS = 8;

export interface SuggestCandidate {
  name: string;
  nameNormalized: string;
  useCount: number;
  lastUsedAt: string | null;
}

/** Plan, section 6.4. The "create" option takes one of the eight places. */
export function suggestProducts<T extends SuggestCandidate>(
  products: readonly T[],
  query: string,
): { items: T[]; canCreate: boolean } {
  const needle = normalizeName(query);
  const canCreate = needle !== '' && !products.some((product) => product.nameNormalized === needle);
  const items = products
    .map((product) => ({ product, group: matchGroup(product.nameNormalized, needle) }))
    .filter((match) => match.group !== null)
    .sort(
      (a, b) =>
        a.group! - b.group! ||
        b.product.useCount - a.product.useCount ||
        (b.product.lastUsedAt ?? '').localeCompare(a.product.lastUsedAt ?? '') ||
        a.product.nameNormalized.localeCompare(b.product.nameNormalized, 'ru'),
    )
    .slice(0, canCreate ? MAX_OPTIONS - 1 : MAX_OPTIONS)
    .map((match) => match.product);
  return { items, canCreate };
}

function matchGroup(name: string, needle: string): number | null {
  if (name.startsWith(needle)) return 0;
  if (!name.includes(needle)) return null;
  // A word starts where the previous character is neither a letter nor a digit.
  for (let index = name.indexOf(needle); index >= 0; index = name.indexOf(needle, index + 1)) {
    if (!/[\p{L}\p{N}]/u.test(name[index - 1] ?? '')) return 1;
  }
  return 2;
}
