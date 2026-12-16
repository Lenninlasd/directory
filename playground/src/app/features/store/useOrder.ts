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

/**
 * The order of a store page (add-store-page design D-20). It is read once from the tab when the page opens, so
 * StorePage is keyed by business id, and written on every change. Names and prices always come from `products`, the
 * catalog being shown: a product no longer in it leaves the lines without a message.
 */
export function useOrder(businessId: string, products: readonly CatalogProduct[]) {
  const key = orderStorageKey(businessId);
  const [order, setOrder] = useState<Order>(() => readSavedOrder(key));
  // Whether the visitor changed the order on this page: only changes are announced (design D-22).
  const [hasChanged, setHasChanged] = useState(false);

  useEffect(() => {
    writeSavedOrder(key, order);
  }, [key, order]);

  const lines = useMemo(() => orderLines(order, products), [order, products]);
  const summary = useMemo(() => orderSummary(lines), [lines]);

  const change = (next: (current: Order) => Order) => {
    setOrder(next);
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
