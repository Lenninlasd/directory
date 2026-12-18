import { createHash } from 'node:crypto';
import type { CatalogCurrency } from './catalogPrice.ts';
import { isPhotoName } from './photoName.ts';

/**
 * The content fingerprint of a published catalog (business-catalog spec, "Content fingerprint";
 * add-catalog-api design D-8). Two catalogs with the same products in the same order have the same
 * fingerprint in any environment, so comparing two fingerprints tells whether `dev` and `prod` publish
 * the same catalog.
 *
 * It is computed from rows read from the database, never from a request body. A price is the database's
 * text with two decimals (`price::text`, design D-12), such as "2500.00", so the result never depends on how
 * a language prints a number.
 */

/** The values of one published product that the fingerprint covers. Ids are left out: they differ between environments. */
export interface FingerprintProduct {
  position: number;
  category: string | null;
  name: string;
  variant: string | null;
  /** The database's text of a `NUMERIC(12,2)`, such as "2500.00", or `null`. */
  price: string | null;
  priceNote: string | null;
  currency: CatalogCurrency;
  description: string | null;
  /**
   * The stored name of the product's photo. Left out or `null`, the product has no photo and its list keeps the
   * eight values it had before photos existed (add-product-photos design D-12).
   */
  photo?: string | null;
}

/** How PostgreSQL prints a non-negative `NUMERIC(12,2)`: no sign, no leading zero, and two decimals. */
const DATABASE_PRICE_TEXT = /^(?:0|[1-9]\d*)\.\d{2}$/;

/**
 * The canonical form the fingerprint hashes: a JSON list with no spaces, with one list per product ordered by
 * position, holding position, category, name, variant, price, price note, currency, and description, and then the
 * photo name only when the product has one. Lists keep that order, which the keys of a JSON object would not promise.
 *
 * The photo goes last and only when present, so a catalog without photos keeps the fingerprint it was published
 * with, and `promote-catalog`, which computes it again, still accepts every catalog published before photos
 * (add-product-photos design D-12). A changed photo changes the fingerprint, so it reaches `prod`.
 */
export function canonicalCatalogContent(products: readonly FingerprintProduct[]): string {
  for (const product of products) {
    checkProduct(product);
  }
  const ordered = [...products].sort((first, second) => first.position - second.position);
  return JSON.stringify(
    ordered.map((product) => [
      product.position,
      product.category,
      product.name,
      product.variant,
      product.price,
      product.priceNote,
      product.currency,
      product.description,
      ...(product.photo == null ? [] : [product.photo]),
    ]),
  );
}

/** The SHA-256 of the UTF-8 bytes of the canonical form, as 64 lowercase hexadecimal characters. */
export function contentFingerprint(products: readonly FingerprintProduct[]): string {
  return createHash('sha256').update(canonicalCatalogContent(products), 'utf8').digest('hex');
}

/**
 * Refuses a value that would make the fingerprint depend on where it was computed. The message names the
 * position only, never a catalog value, since it may reach the logs.
 */
function checkProduct(product: FingerprintProduct): void {
  if (!Number.isSafeInteger(product.position) || product.position < 0) {
    throw new Error('Content fingerprint: a product has a position that is not a whole number from 0');
  }
  if (product.price !== null && !DATABASE_PRICE_TEXT.test(product.price)) {
    throw new Error(
      `Content fingerprint: the price at position ${product.position} is not the database's text with two decimals`,
    );
  }
  if (product.photo != null && !isPhotoName(product.photo)) {
    throw new Error(`Content fingerprint: the photo at position ${product.position} is not a stored photo name`);
  }
}
