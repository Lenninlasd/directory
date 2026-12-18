/** A published product (business-catalog spec, "Public catalog"). */
export interface CatalogProduct {
  id: string;
  /** Free text, "Section / Part" for a part inside a section, or `null` (directory spec, "Store page catalog"). */
  category: string | null;
  name: string;
  variant: string | null;
  /** In the catalog's currency; `null` when the product has no price. */
  price: number | null;
  /** Shown in place of a missing price (business-catalog spec, "Price note"). */
  priceNote: string | null;
  description: string | null;
  /** The stored name of its photo, or `null`. `photoUrl` makes its address (add-product-photos design D-11). */
  photo: string | null;
}

/** The currencies a catalog can use (business-catalog spec, "Deliberate exclusions"). */
export type CatalogCurrency = 'COP' | 'EUR';

/** The answer of `GET /businesses/{id}/catalog`. A business that never published has `null` and `[]`. */
export interface Catalog {
  currency: CatalogCurrency | null;
  /** In catalog order. */
  products: CatalogProduct[];
}

/** The route answered `404`: the id matches no active business (directory spec, "Store page states"). */
export class CatalogNotFoundError extends Error {
  constructor() {
    super('The business of this catalog was not found');
    this.name = 'CatalogNotFoundError';
  }
}

// VITE_API_BASE_URL is empty in local development, where the Vite dev server proxies `/businesses`.
export async function fetchCatalog(businessId: string): Promise<Catalog> {
  const url = `${import.meta.env.VITE_API_BASE_URL ?? ''}/businesses/${encodeURIComponent(businessId)}/catalog`;
  const response = await fetch(url);
  if (response.status === 404) {
    throw new CatalogNotFoundError();
  }
  if (!response.ok) {
    // The UI shows one friendly message; the status is only for debugging.
    throw new Error(`GET ${url} failed with status ${response.status}`);
  }
  return (await response.json()) as Catalog;
}
