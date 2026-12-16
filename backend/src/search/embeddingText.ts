// semantic-search spec, "Embedded text"; add-directory-assistant design D-2.
// The field names are also the column names, so the word search builds `concat_ws(' ', …)` from these constants.

/** The fields of a business that are embedded and searched by words, in order. */
export const BUSINESS_TEXT_FIELDS = ['name', 'category', 'description'] as const;

/** The fields of a published product that are embedded and searched by words, in order. */
export const PRODUCT_TEXT_FIELDS = ['category', 'name', 'variant', 'description'] as const;

type TextFields<Field extends string> = Readonly<Record<Field, string | null>>;

export type BusinessTextFields = TextFields<(typeof BUSINESS_TEXT_FIELDS)[number]>;
export type ProductTextFields = TextFields<(typeof PRODUCT_TEXT_FIELDS)[number]>;

/** The listed fields only, trimmed, one per line, skipping empty ones. Any other field of the row is never read. */
function joinFields<Field extends string>(fields: readonly Field[], row: TextFields<Field>): string {
  return fields
    .map((field) => row[field]?.trim() ?? '')
    .filter((value) => value !== '')
    .join('\n');
}

/** The text sent to the embedding provider for a business: name, category, and description. */
export function businessEmbeddingText(business: BusinessTextFields): string {
  return joinFields(BUSINESS_TEXT_FIELDS, business);
}

/** The text sent to the embedding provider for a product: category, name, variant, and description, never a price. */
export function productEmbeddingText(product: ProductTextFields): string {
  return joinFields(PRODUCT_TEXT_FIELDS, product);
}
