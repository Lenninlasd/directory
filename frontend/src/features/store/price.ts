import type { CatalogCurrency, CatalogProduct } from '../../api/catalog.ts';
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

/** What a product shows as its price: the price, its note, or "Precio a consultar" (directory spec, "Store page prices"). */
export function priceText(product: Pick<CatalogProduct, 'price' | 'priceNote'>, currency: CatalogCurrency): string {
  if (product.price !== null) {
    return formatPrice(product.price, currency);
  }
  return product.priceNote ?? strings.priceOnRequest;
}
