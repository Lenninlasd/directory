import type { CatalogProduct } from '../../api/catalog.ts';
import { strings } from '../../strings.ts';

/** One catalog product shown as a row of a product (a size, or a product alone). */
export interface CatalogRow {
  product: CatalogProduct;
  /** The variant, or for a product with several rows its description or name; `null` for a product alone without a variant. */
  label: string | null;
  /** The row's own description, when the rows of its product do not share one and it is not the label. */
  description: string | null;
}

/** A product as shown: one name, with a row per catalog product that shares it. */
export interface CatalogItem {
  /** The name as first written in the catalog. */
  name: string;
  /** The description every row shares, shown once under the name. */
  description: string | null;
  /** The first photo among its rows, or `null` (directory spec, "Store page product photos", "Sizes of a product"). */
  photo: string | null;
  rows: CatalogRow[];
}

/** The products of a section with the same part, or with no part (`name` `null`). */
export interface CatalogPart {
  name: string | null;
  items: CatalogItem[];
}

export interface CatalogSection {
  /** The section's place, with two digits: "01". */
  number: string;
  name: string;
  /** How many catalog products the section has, each size counting as one. */
  count: number;
  parts: CatalogPart[];
}

const SECTION_SEPARATOR = ' / ';

/** Names are compared without case, accents, or extra spaces (directory spec, "Store page catalog"). */
function productNameKey(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** "Bebidas / Frías" is the part "Frías" of the section "Bebidas"; a category with no part has `null`. */
function splitCategory(category: string | null): { section: string; part: string | null } {
  if (category === null) {
    return { section: strings.otherSection, part: null };
  }
  const separator = category.indexOf(SECTION_SEPARATOR);
  if (separator === -1) {
    return { section: category, part: null };
  }
  return { section: category.slice(0, separator), part: category.slice(separator + SECTION_SEPARATOR.length) };
}

/** Groups items by key in order of first appearance, keeping each group's items in their order. */
function groupInOrder<T, K>(items: readonly T[], keyOf: (item: T) => K): T[][] {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [item]);
    } else {
      group.push(item);
    }
  }
  return [...groups.values()];
}

// Follows the playground store's product card (add-store-page design, "The reference design"): a description
// shared by every row is shown once, so a row without a variant is then labeled by name.
function toItem(products: CatalogProduct[]): CatalogItem {
  const [first, ...others] = products;
  if (first === undefined) {
    throw new Error('A product group is never empty');
  }
  const sharedDescription = others.every((product) => product.description === first.description)
    ? first.description
    : null;
  const photo = products.find((product) => product.photo !== null)?.photo ?? null;
  if (others.length === 0) {
    return { name: first.name, description: sharedDescription, photo, rows: [{ product: first, label: first.variant, description: null }] };
  }
  const rows = products.map((product) => {
    const label = product.variant ?? (sharedDescription === null ? product.description : null) ?? product.name;
    const ownDescription = sharedDescription === null && product.description !== label ? product.description : null;
    return { product, label, description: ownDescription };
  });
  return { name: first.name, description: sharedDescription, photo, rows };
}

/**
 * Whether any product of the catalog has a photo: only then do visitors see the squares (add-product-photos design
 * D-15). Computed once for the page.
 */
export function catalogHasPhotos(products: readonly CatalogProduct[]): boolean {
  return products.some((product) => product.photo !== null);
}

/**
 * The catalog as sections, parts, and products, in catalog order (directory spec, "Store page catalog";
 * add-store-page design D-8). Every level follows the order of first appearance.
 */
export function buildCatalogView(products: readonly CatalogProduct[]): CatalogSection[] {
  const bySection = groupInOrder(products, (product) => splitCategory(product.category).section);
  return bySection.map((sectionProducts, index) => {
    const [first] = sectionProducts;
    const parts = groupInOrder(sectionProducts, (product) => splitCategory(product.category).part).map(
      (partProducts) => ({
        name: splitCategory(partProducts[0]?.category ?? null).part,
        items: groupInOrder(partProducts, (product) => productNameKey(product.name)).map(toItem),
      }),
    );
    return {
      number: String(index + 1).padStart(2, '0'),
      name: splitCategory(first?.category ?? null).section,
      count: sectionProducts.length,
      parts,
    };
  });
}
