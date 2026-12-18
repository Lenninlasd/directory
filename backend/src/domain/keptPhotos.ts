import type { DraftItem } from './catalogItem.ts';

/**
 * Photos kept by an import (business-catalog spec, "Photos kept by an import"; add-product-photos design D-25). A
 * catalog file has no photos, so a new menu keeps the published ones: each product gets the photo of the published
 * product with exactly the same category and name, whatever its size. A renamed or moved product gets none, since a
 * wrong photo is worse than none. Pure: no database, no framework.
 */

/** What an import needs of a published product. */
export interface PublishedPhoto {
  category: string | null;
  name: string;
  photo: string | null;
}

/** One key per category and name, which tells a missing category from a category written "null". */
function productKey(product: { category: string | null; name: string }): string {
  return JSON.stringify([product.category, product.name]);
}

/**
 * The products with the photo of their published product, or `null`. `published` is in catalog order: the first row
 * of that category and name that has a photo decides. The products given are not changed.
 */
export function keepPublishedPhotos(products: readonly DraftItem[], published: readonly PublishedPhoto[]): DraftItem[] {
  const photos = new Map<string, string>();
  for (const product of published) {
    const key = productKey(product);
    if (product.photo !== null && !photos.has(key)) {
      photos.set(key, product.photo);
    }
  }
  return products.map((product) => ({ ...product, photo: photos.get(productKey(product)) ?? null }));
}
