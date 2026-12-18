/**
 * The product under review and the rules of its fields, shared by the catalog file and the admin's product
 * route, so both follow the same limits (business-catalog spec, "Catalog file" and "Price note";
 * add-catalog-api design D-2 and D-5).
 *
 * A text is trimmed, stored trimmed, and its length counted in Unicode characters, as `description.ts` does.
 * A rule that fails names its field, never its value, so problems can be printed without catalog data.
 */

export const MAX_CATALOG_TEXT_LENGTH = 120;
export const MAX_CATALOG_DESCRIPTION_LENGTH = 500;
/** The largest value of `NUMERIC(12,2)`, the type of both price columns (add-catalog-storage, design D-4). */
export const MAX_CATALOG_PRICE = 9999999999.99;

/** The result of reading one value: the value as stored, or no value when it breaks its rule. */
export type FieldCheck<T> = { valid: true; value: T } | { valid: false };

/** A product under review, as stored in `catalog_import_items`, without its position and review flags. */
export interface DraftProduct {
  category: string | null;
  name: string;
  variant: string | null;
  priceText: string | null;
  price: number | null;
  priceNote: string | null;
  description: string | null;
}

/** A product under review with its position in the file and its review flags, as `catalog_import_items` holds it. */
export interface DraftItem extends DraftProduct {
  position: number;
  /** Left out of publishing by the admin. */
  excluded: boolean;
  /** Saved by the admin, who typed its price. */
  edited: boolean;
  /**
   * The stored name of its photo (business-catalog spec, "Photo upload"). Left out for a product of the catalog
   * file, which has none; an import gives it the published one with "Photos kept by an import", and it changes
   * only with "Product photo update" (add-product-photos design D-10, D-25).
   */
  photo?: string | null;
}

/** What the admin may change in a product under review: everything but the price text, which is kept. */
export type SavedProductFields = Omit<DraftProduct, 'priceText'>;

/** A product of the catalog file, as in `extraction.categories[].products[]`, before its values are checked. */
export interface FileProductInput {
  name: unknown;
  variant: unknown;
  priceText: unknown;
  price: unknown;
  description: unknown;
}

/** The body fields of `PUT /businesses/{id}/catalog/draft/items/{position}`, besides `excluded`. */
export interface SavedProductInput {
  category: unknown;
  name: unknown;
  variant: unknown;
  price: unknown;
  priceNote: unknown;
  description: unknown;
}

export type ProductResult<T> = { valid: true; product: T } | { valid: false; fields: string[] };

/** A text of 1 to `maxLength` Unicode characters after trimming, returned trimmed. */
export function readRequiredCatalogText(value: unknown, maxLength: number): FieldCheck<string> {
  if (typeof value !== 'string') {
    return { valid: false };
  }
  const text = value.trim();
  const length = [...text].length;
  return length >= 1 && length <= maxLength ? { valid: true, value: text } : { valid: false };
}

/** `null`, or a text that follows `readRequiredCatalogText`. */
export function readOptionalCatalogText(value: unknown, maxLength: number): FieldCheck<string | null> {
  return value === null ? { valid: true, value: null } : readRequiredCatalogText(value, maxLength);
}

/** `null`, or a number from 0 to 9999999999.99 with at most two decimals. */
export function readCatalogPrice(value: unknown): FieldCheck<number | null> {
  if (value === null) {
    return { valid: true, value: null };
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_CATALOG_PRICE) {
    return { valid: false };
  }
  // The database rounds a third decimal instead of refusing it, so it is refused here
  // (add-catalog-storage, design, "Documentation checked").
  return Math.round(value * 100) / 100 === value ? { valid: true, value } : { valid: false };
}

/**
 * The product under review for a product of the catalog file. A product with no price gets its price text
 * as its price note, such as "Precio del día", and a product with a price gets none (design D-2).
 * `category` is the name of its category, already checked with `readOptionalCatalogText`.
 */
export function draftProductFromFile(category: string | null, input: FileProductInput): ProductResult<DraftProduct> {
  const name = readRequiredCatalogText(input.name, MAX_CATALOG_TEXT_LENGTH);
  const variant = readOptionalCatalogText(input.variant, MAX_CATALOG_TEXT_LENGTH);
  const priceText = readOptionalCatalogText(input.priceText, MAX_CATALOG_TEXT_LENGTH);
  const price = readCatalogPrice(input.price);
  const description = readOptionalCatalogText(input.description, MAX_CATALOG_DESCRIPTION_LENGTH);

  if (!name.valid || !variant.valid || !priceText.valid || !price.valid || !description.valid) {
    return {
      valid: false,
      fields: invalidFields({ name, variant, priceText, price, description }),
    };
  }
  return {
    valid: true,
    product: {
      category,
      name: name.value,
      variant: variant.value,
      priceText: priceText.value,
      price: price.value,
      priceNote: price.value === null ? priceText.value : null,
      description: description.value,
    },
  };
}

/** The fields the admin saves for a product under review. A price and a price note together are refused. */
export function savedProductFromFields(input: SavedProductInput): ProductResult<SavedProductFields> {
  const category = readOptionalCatalogText(input.category, MAX_CATALOG_TEXT_LENGTH);
  const name = readRequiredCatalogText(input.name, MAX_CATALOG_TEXT_LENGTH);
  const variant = readOptionalCatalogText(input.variant, MAX_CATALOG_TEXT_LENGTH);
  const price = readCatalogPrice(input.price);
  const note = readOptionalCatalogText(input.priceNote, MAX_CATALOG_TEXT_LENGTH);
  const description = readOptionalCatalogText(input.description, MAX_CATALOG_DESCRIPTION_LENGTH);
  // A product with a price has no price note (spec, "Price note").
  const priceNote: FieldCheck<string | null> =
    note.valid && note.value !== null && price.valid && price.value !== null ? { valid: false } : note;

  if (!category.valid || !name.valid || !variant.valid || !price.valid || !priceNote.valid || !description.valid) {
    return {
      valid: false,
      fields: invalidFields({ category, name, variant, price, priceNote, description }),
    };
  }
  return {
    valid: true,
    product: {
      category: category.value,
      name: name.value,
      variant: variant.value,
      price: price.value,
      priceNote: priceNote.value,
      description: description.value,
    },
  };
}

/** The names of the checks that failed, in the order of the fields. */
function invalidFields(checks: Record<string, FieldCheck<unknown>>): string[] {
  return Object.entries(checks)
    .filter(([, check]) => !check.valid)
    .map(([field]) => field);
}
