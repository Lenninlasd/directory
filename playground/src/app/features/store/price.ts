import type { CatalogCurrency, CatalogProduct } from '../../api/catalog.ts';
import type { OrderSummary } from './order.ts';
import { strings } from '../../strings.ts';

// add-store-page design D-9: prices are formatted by hand. `Intl.NumberFormat` with `es-ES` does not group
// four-digit numbers ("1200,50 €"), and the ICU data of Node, which runs the tests, can differ from browsers'.
const NBSP = ' ';

function groupThousands(integer: number): string {
  return String(integer).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** A price in the catalog's currency (directory spec, "Store page prices", scenario "Price formats"). */
export function formatPrice(price: number, currency: CatalogCurrency): string {
  if (price === 0) {
    return strings.free;
  }
  // Whole cents, so a binary fraction such as 0.1 + 0.2 never shows.
  const cents = Math.round(price * 100);
  const integer = groupThousands(Math.trunc(cents / 100));
  const fraction = String(cents % 100).padStart(2, '0');
  if (currency === 'COP') {
    return `$${NBSP}${cents % 100 === 0 ? integer : `${integer},${fraction}`}`;
  }
  return `${integer},${fraction}${NBSP}€`;
}

/**
 * The total of an order (directory spec, "Store page order panel", scenario "The total"): the amount of the priced
 * products, or "Precio a consultar" when none has a price, and "+ lo que falta consultar" under it when some products
 * have no price.
 */
export function orderTotalText(summary: OrderSummary, currency: CatalogCurrency): { amount: string; pending: string | null } {
  if (summary.total === null) {
    return { amount: strings.priceOnRequest, pending: null };
  }
  return { amount: formatPrice(summary.total, currency), pending: summary.hasUnpriced ? strings.orderPending : null };
}

/** The total on one line, for the announcement of the order: "$ 16.000 + lo que falta consultar" (design D-22). */
export function orderTotalLine(summary: OrderSummary, currency: CatalogCurrency): string {
  const { amount, pending } = orderTotalText(summary, currency);
  return pending === null ? amount : `${amount} ${pending}`;
}

/** What a product shows as its price: the price, its note, or "Precio a consultar" (directory spec, "Store page prices"). */
export function priceText(product: Pick<CatalogProduct, 'price' | 'priceNote'>, currency: CatalogCurrency): string {
  if (product.price !== null) {
    return formatPrice(product.price, currency);
  }
  return product.priceNote ?? strings.priceOnRequest;
}
