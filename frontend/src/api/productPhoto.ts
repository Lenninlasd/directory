import type { Catalog } from './catalog.ts';
import { UnauthorizedError } from './openingHours.ts';

// The two steps of saving a product photo (add-product-photos design D-21): the site stores the bytes and gives their
// name, then the API gives that name to the products. Both take the admin key of the environment.

/** `PUT …/catalog/photo` answered `409` with `catalog_changed`: the catalog was published again meanwhile. */
export class CatalogChangedError extends Error {
  constructor() {
    super('The catalog changed while the photo was saved');
    this.name = 'CatalogChangedError';
  }
}

/** On the site itself, which serves the photos too: the dev server sends it to the `dev` site (design D-20). */
const PHOTO_UPLOAD_URL = '/photos';

/**
 * `POST /photos` (business-catalog spec, "Photo upload"). Sends the prepared JPEG and returns the name it is stored
 * under. Throws `UnauthorizedError` on `401`, and a plain error with the status on any other failure.
 */
export async function uploadPhoto(input: { photo: Blob; adminKey: string }): Promise<string> {
  const response = await fetch(PHOTO_UPLOAD_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${input.adminKey}`, 'content-type': 'image/jpeg' },
    body: input.photo,
  });
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  if (!response.ok) {
    // The UI shows one friendly message; the status is only for debugging.
    throw new Error(`POST ${PHOTO_UPLOAD_URL} failed with status ${response.status}`);
  }
  const body = (await response.json()) as { photo: string };
  return body.photo;
}

/** The `error` code of a JSON error body, or `null` when the body has none. */
async function errorCode(response: Response): Promise<unknown> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return body?.error ?? null;
}

/**
 * `PUT /businesses/{id}/catalog/photo` (business-catalog spec, "Product photo update"). Gives the stored photo to the
 * products shown as one, and returns the public catalog with it. Throws `UnauthorizedError` on `401`,
 * `CatalogChangedError` on `409` with `catalog_changed`, and a plain error with the status on any other failure.
 */
export async function saveProductPhoto(input: {
  businessId: string;
  productIds: readonly string[];
  photo: string;
  adminKey: string;
}): Promise<Catalog> {
  const url = `${import.meta.env.VITE_API_BASE_URL ?? ''}/businesses/${encodeURIComponent(input.businessId)}/catalog/photo`;
  const response = await fetch(url, {
    method: 'PUT',
    headers: { authorization: `Bearer ${input.adminKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ productIds: input.productIds, photo: input.photo }),
  });
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  if (response.status === 409 && (await errorCode(response)) === 'catalog_changed') {
    throw new CatalogChangedError();
  }
  if (!response.ok) {
    throw new Error(`PUT ${url} failed with status ${response.status}`);
  }
  return (await response.json()) as Catalog;
}
