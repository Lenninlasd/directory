import type { CatalogProduct } from '../../api/catalog.ts';

/**
 * An order: units per product id (directory spec, "Store page order memory"). Only ids and units are kept,
 * so names and prices always come from the catalog being shown (add-store-page design D-20).
 */
export type Order = Readonly<Record<string, number>>;

/** A line of the order, in catalog order. */
export interface OrderLine {
  product: CatalogProduct;
  units: number;
  /** `units` times the price, or `null` for a product with no price. */
  amount: number | null;
}

export interface OrderSummary {
  /** Units of every line. */
  count: number;
  /** The sum of the priced lines, or `null` when no line has a price. */
  total: number | null;
  /** Whether some line has no price, so the total leaves it out. */
  hasUnpriced: boolean;
}

/** `{producto}` of the directory spec: the name followed by the variant, or the name alone. */
export function productTitle(product: Pick<CatalogProduct, 'name' | 'variant'>): string {
  return product.variant === null ? product.name : `${product.name} ${product.variant}`;
}

export function addUnit(order: Order, productId: string): Order {
  return { ...order, [productId]: (order[productId] ?? 0) + 1 };
}

/** One unit less; a product at 0 leaves the order (directory spec, "Store page quantities"). */
export function removeUnit(order: Order, productId: string): Order {
  const units = order[productId];
  if (units === undefined) {
    return order;
  }
  return units <= 1 ? removeLine(order, productId) : { ...order, [productId]: units - 1 };
}

export function removeLine(order: Order, productId: string): Order {
  return Object.fromEntries(Object.entries(order).filter(([id]) => id !== productId));
}

/** The lines of an order in catalog order. An id no longer in the catalog is dropped without a message. */
export function orderLines(order: Order, products: readonly CatalogProduct[]): OrderLine[] {
  return products.flatMap((product) => {
    const units = order[product.id];
    if (units === undefined) {
      return [];
    }
    return [{ product, units, amount: product.price === null ? null : product.price * units }];
  });
}

/** The count and total of the order panel (directory spec, "Store page order panel", scenario "The total"). */
export function orderSummary(lines: readonly OrderLine[]): OrderSummary {
  let count = 0;
  let total: number | null = null;
  let hasUnpriced = false;
  for (const line of lines) {
    count += line.units;
    if (line.amount === null) {
      hasUnpriced = true;
    } else {
      total = (total ?? 0) + line.amount;
    }
  }
  return { count, total, hasUnpriced };
}

/**
 * Reads an order kept in the tab. Anything but an object of positive whole units, for example a value
 * written by an older version, gives an empty order rather than a broken page.
 */
export function parseSavedOrder(text: string | null): Order {
  if (text === null) {
    return {};
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  const entries = Object.entries(value);
  const valid = entries.every(([, units]) => typeof units === 'number' && Number.isInteger(units) && units > 0);
  return valid ? (Object.fromEntries(entries) as Order) : {};
}
