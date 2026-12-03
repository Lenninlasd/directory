import type { DraftItem } from './catalogItem.ts';
import { isUnlikelyPrice, readPriceText, type CatalogCurrency } from './catalogPrice.ts';

/**
 * The doubts of the products under review, and whether the draft can be published (business-catalog spec,
 * "Price doubts" and "Reading the draft"; add-catalog-api design D-3). The rules are those of
 * `price_warnings` and `half_names` in catalog-lab/src/catalog_lab/score.py, without `no_currency`, since a
 * file with no currency is refused.
 *
 * Doubts are computed from the stored values every time, never stored: `half_name` depends on the
 * neighbors, so saving one product can change the doubts of another.
 */

/** In the order of the spec's table, which is the order they are listed in. */
export type PriceDoubt = 'half_name' | 'missing_price' | 'no_source' | 'unverified' | 'mismatch' | 'unlikely';

/** Prices that code cannot check, which block publishing (Owner decision E). */
const BLOCKING_DOUBTS: ReadonlySet<PriceDoubt> = new Set(['no_source', 'unverified', 'mismatch']);

export interface DraftReview {
  /** The doubts of each item, in the order of the items. */
  doubts: PriceDoubt[][];
  /** The positions of the items that are not excluded and have a blocking doubt. */
  blockingPositions: number[];
  /** At least one item is not excluded, and none of those has a blocking doubt. */
  canPublish: boolean;
}

/** Reviews the items of one draft, given in file order, in the draft's currency. */
export function reviewDraft(items: readonly DraftItem[], currency: CatalogCurrency): DraftReview {
  const doubts = items.map((item, index) =>
    isHalfName(items, index) ? (['half_name'] as PriceDoubt[]) : priceDoubts(item, currency),
  );
  const blockingPositions = items
    .filter((item, index) => !item.excluded && (doubts[index] ?? []).some((doubt) => BLOCKING_DOUBTS.has(doubt)))
    .map((item) => item.position);
  const canPublish = items.some((item) => !item.excluded) && blockingPositions.length === 0;
  return { doubts, blockingPositions, canPublish };
}

function priceDoubts(item: DraftItem, currency: CatalogCurrency): PriceDoubt[] {
  if (item.price === null) {
    return ['missing_price'];
  }
  const unlikely: PriceDoubt[] = isUnlikelyPrice(item.price, currency) ? ['unlikely'] : [];
  // The admin typed this price, so its text from the file no longer says anything about it.
  if (item.edited) {
    return unlikely;
  }
  if (item.priceText === null) {
    return ['no_source', ...unlikely];
  }
  const amount = readPriceText(item.priceText, currency);
  if (amount === null) {
    return ['unverified', ...unlikely];
  }
  // Compared in cents, as catalog-lab rounds before comparing (design D-4).
  return toCents(amount) === toCents(item.price) ? unlikely : ['mismatch', ...unlikely];
}

/**
 * No price, no price text, and no description, and the item just before or after it in the same category has
 * a price: likely half of a name written in two lines. An excluded item next to it counts as no neighbor, and
 * the search does not go past it.
 */
function isHalfName(items: readonly DraftItem[], index: number): boolean {
  const item = items[index];
  if (item === undefined || item.price !== null || item.priceText !== null || item.description !== null) {
    return false;
  }
  return [items[index - 1], items[index + 1]].some(
    (neighbor) =>
      neighbor !== undefined && !neighbor.excluded && neighbor.category === item.category && neighbor.price !== null,
  );
}

function toCents(amount: number): number {
  return Math.round(amount * 100);
}
