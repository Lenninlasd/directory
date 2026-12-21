import { useEffect, useMemo, useState } from 'react';
import type { CatalogProduct } from '../../api/catalog.ts';
import {
  addUnit,
  orderLines,
  orderSummary,
  parseSavedOrder,
  removeLine,
  removeUnit,
  type Order,
} from './order.ts';

/** Where the tab keeps the order of a business: only product ids and units (directory spec, "Store page order memory"). */
export function orderStorageKey(businessId: string): string {
  return `alameda.order.v1.${businessId}`;
}

// Every storage call is in a `try`: a browser that refuses storage, as some private modes do, leaves the order in
// memory only (scenario "Storage refused").
function readSavedOrder(key: string): Order {
  try {
    return parseSavedOrder(sessionStorage.getItem(key));
  } catch {
    return {};
  }
}

function writeSavedOrder(key: string, order: Order): void {
  try {
    if (Object.keys(order).length === 0) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, JSON.stringify(order));
    }
  } catch {
    // The order stays in memory until the page is left or reloaded.
  }
}

/** The order of one business, with the storage key it was read from, or `null` while the business id is unknown. */
interface KeptOrder {
  key: string | null;
  order: Order;
}

function readKeptOrder(key: string | null): KeptOrder {
  return { key, order: key === null ? {} : readSavedOrder(key) };
}

/**
 * The order of a store page (add-store-page design D-20). It is read from the tab once the business id is known, and
 * written on every change. At /store/{name} the id is `null` until the business list arrives (add-store-slugs design
 * D-5): until then nothing is read or written, so the order kept for the business is never replaced by an empty one.
 * StorePage is keyed by its address, so the id changes at most once, from `null`. Names and prices always come from
 * `products`, the catalog being shown: a product no longer in it leaves the lines without a message.
 */
export function useOrder(businessId: string | null, products: readonly CatalogProduct[]) {
  const key = businessId === null ? null : orderStorageKey(businessId);
  const [kept, setKept] = useState<KeptOrder>(() => readKeptOrder(key));
  // Whether the visitor changed the order on this page: only changes are announced (design D-22).
  const [hasChanged, setHasChanged] = useState(false);
  // Read again during the render when the id becomes known, the way React adjusts state to a changed prop, so no
  // render shows or writes the order of no business under the key of the real one.
  if (kept.key !== key) {
    setKept(readKeptOrder(key));
  }
  const order = kept.order;

  useEffect(() => {
    if (kept.key !== null) {
      writeSavedOrder(kept.key, kept.order);
    }
  }, [kept]);

  const lines = useMemo(() => orderLines(order, products), [order, products]);
  const summary = useMemo(() => orderSummary(lines), [lines]);

  const change = (next: (current: Order) => Order) => {
    setKept((current) => ({ key: current.key, order: next(current.order) }));
    setHasChanged(true);
  };

  return {
    order,
    lines,
    summary,
    hasChanged,
    add: (productId: string) => change((current) => addUnit(current, productId)),
    remove: (productId: string) => change((current) => removeUnit(current, productId)),
    removeLine: (productId: string) => change((current) => removeLine(current, productId)),
    clear: () => change(() => ({})),
  };
}

export type OrderState = ReturnType<typeof useOrder>;
