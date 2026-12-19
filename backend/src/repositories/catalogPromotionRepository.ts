import type { Execute } from '../db/database.ts';
import type { FingerprintProduct } from '../domain/catalogFingerprint.ts';
import type { CatalogCurrency } from '../domain/catalogPrice.ts';
import { SOURCE_KINDS, type SourceKind } from '../import/catalogFile.ts';
import {
  readCurrency,
  readInteger,
  readNullableString,
  readPhoto,
  readPrice,
  readString,
  unexpected,
} from './catalogRecords.ts';

/**
 * SQL of the promotion command, run from the developer's machine in `dev` and `prod` (business-catalog spec,
 * "Catalog promotion"; add-catalog-api design D-9 and D-10). Separate from `catalogRepository.ts`, which the
 * Lambda uses, as `importRepository.ts` is separate from `businessRepository.ts`. It reads the private
 * `google_place_id`, the only id a business has in both environments.
 */

// The latest published import of the active business with that place id: the one whose products are live.
const FIND_PLACE_CATALOG_SQL = `
SELECT
  business.id::text AS business_id,
  business.name AS name,
  latest.id::text AS import_id,
  latest.source_kind AS source_kind,
  latest.source_sha256 AS source_sha256,
  latest.model AS model,
  latest.prompt_version AS prompt_version,
  latest.currency AS currency,
  latest.content_sha256 AS content_sha256
FROM businesses AS business
LEFT JOIN LATERAL (
  SELECT latest.id, latest.source_kind, latest.source_sha256, latest.model, latest.prompt_version, latest.currency,
    latest.content_sha256
  FROM catalog_imports AS latest
  WHERE latest.business_id = business.id AND latest.status = 'published'
  ORDER BY latest.published_at DESC NULLS LAST, latest.imported_at DESC
  LIMIT 1
) AS latest ON true
WHERE business.google_place_id = :googlePlaceId AND business.is_active = true
`;

// The price is the database's text, which the fingerprint uses as is (design D-12). The photo is part of the
// fingerprint too, and its file is copied to prod's storage (add-product-photos design D-12, D-13).
const FIND_IMPORT_PRODUCTS_SQL = `
SELECT
  position AS position,
  category AS category,
  name AS name,
  variant AS variant,
  price::text AS price,
  price_note AS price_note,
  currency AS currency,
  description AS description,
  photo AS photo
FROM products WHERE import_id = CAST(:importId AS uuid)
ORDER BY position
`;

// Design D-9: a promoted import keeps the source kind, menu SHA-256, model, and prompt version of the dev import,
// so prod knows where its catalog came from, and names that import in `promoted_from`.
const INSERT_PROMOTED_IMPORT_SQL = `
INSERT INTO catalog_imports (business_id, status, source_kind, source_sha256, model, prompt_version, currency, content_sha256, promoted_from, published_at)
SELECT business.id, 'published', :sourceKind, :sourceSha256, :model, :promptVersion, :currency, :contentSha256,
  CAST(:promotedFrom AS uuid), CURRENT_TIMESTAMP
FROM businesses AS business
WHERE business.id = CAST(:businessId AS uuid) AND business.is_active = true
RETURNING id::text AS import_id
`;

const DELETE_PRODUCTS_SQL = `
DELETE FROM products WHERE business_id = CAST(:businessId AS uuid)
`;

// Each product carries its position, so the order never depends on `jsonb_to_recordset` (design, "Documentation
// checked on 2026-12-02"). A price travels as the database's text, such as "2500.00".
const INSERT_PRODUCTS_SQL = `
WITH new_products AS (
  INSERT INTO products (business_id, import_id, position, category, name, variant, price, price_note, currency, description, photo)
  SELECT CAST(:businessId AS uuid), CAST(:importId AS uuid), item.position, item.category, item.name, item.variant,
    item.price, item.price_note, item.currency, item.description, item.photo
  FROM jsonb_to_recordset(CAST(:products AS jsonb))
    AS item(position integer, category text, name text, variant text, price numeric, price_note text, currency text, description text, photo text)
  RETURNING 1
)
SELECT count(*)::integer AS product_count FROM new_products
`;

/** The values of a published import that a promotion copies. */
export interface PublishedImport {
  importId: string;
  sourceKind: SourceKind;
  sourceSha256: string;
  model: string;
  promptVersion: string;
  currency: CatalogCurrency;
  contentSha256: string;
}

export interface PlaceCatalog {
  businessId: string;
  name: string;
  /** `null` when the business never published a catalog in this environment. */
  latestImport: PublishedImport | null;
}

function readSourceKind(record: Record<string, unknown>, column: string): SourceKind {
  const value = record[column];
  if (!(SOURCE_KINDS as readonly unknown[]).includes(value)) {
    throw unexpected(column);
  }
  return value as SourceKind;
}

/** The active business with that place id and its latest published import, or `null` when there is none. */
export async function findPlaceCatalog(execute: Execute, googlePlaceId: string): Promise<PlaceCatalog | null> {
  const [record] = await execute(FIND_PLACE_CATALOG_SQL, { googlePlaceId });
  if (record === undefined) {
    return null;
  }
  const business = { businessId: readString(record, 'business_id'), name: readString(record, 'name') };
  if (record.import_id === null) {
    return { ...business, latestImport: null };
  }
  return {
    ...business,
    latestImport: {
      importId: readString(record, 'import_id'),
      sourceKind: readSourceKind(record, 'source_kind'),
      sourceSha256: readString(record, 'source_sha256'),
      model: readString(record, 'model'),
      promptVersion: readString(record, 'prompt_version'),
      currency: readCurrency(record, 'currency'),
      contentSha256: readString(record, 'content_sha256'),
    },
  };
}

/** The published products of one import, ordered by position, in the form the fingerprint takes. */
export async function findImportProducts(execute: Execute, importId: string): Promise<FingerprintProduct[]> {
  const records = await execute(FIND_IMPORT_PRODUCTS_SQL, { importId });
  return records.map((record) => ({
    position: readInteger(record, 'position'),
    category: readNullableString(record, 'category'),
    name: readString(record, 'name'),
    variant: readNullableString(record, 'variant'),
    price: readPrice(record, 'price').text,
    priceNote: readNullableString(record, 'price_note'),
    currency: readCurrency(record, 'currency'),
    description: readNullableString(record, 'description'),
    photo: readPhoto(record, 'photo'),
  }));
}

/** Records a published import copied from `dev`. Returns its id, or `null` when the business is not active. */
export async function insertPromotedImport(
  execute: Execute,
  promoted: Omit<PublishedImport, 'importId'> & { businessId: string; promotedFrom: string },
): Promise<string | null> {
  const [record] = await execute(INSERT_PROMOTED_IMPORT_SQL, {
    businessId: promoted.businessId,
    sourceKind: promoted.sourceKind,
    sourceSha256: promoted.sourceSha256,
    model: promoted.model,
    promptVersion: promoted.promptVersion,
    currency: promoted.currency,
    contentSha256: promoted.contentSha256,
    promotedFrom: promoted.promotedFrom,
  });
  return record === undefined ? null : readString(record, 'import_id');
}

/**
 * Replaces the published products of a business with `products`, under the import `importId`. Two statements,
 * so it runs inside the promotion's transaction. Returns how many products were inserted.
 */
export async function replaceProducts(
  execute: Execute,
  replacement: { businessId: string; importId: string; products: FingerprintProduct[] },
): Promise<number> {
  await execute(DELETE_PRODUCTS_SQL, { businessId: replacement.businessId });
  const products = replacement.products.map((product) => ({
    position: product.position,
    category: product.category,
    name: product.name,
    variant: product.variant,
    price: product.price,
    price_note: product.priceNote,
    currency: product.currency,
    description: product.description,
    photo: product.photo ?? null,
  }));
  const [record] = await execute(INSERT_PRODUCTS_SQL, {
    businessId: replacement.businessId,
    importId: replacement.importId,
    products: JSON.stringify(products),
  });
  return record === undefined ? 0 : readInteger(record, 'product_count');
}
