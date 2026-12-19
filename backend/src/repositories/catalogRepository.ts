import type { Execute } from '../db/database.ts';
import type { FingerprintProduct } from '../domain/catalogFingerprint.ts';
import type { DraftItem, SavedProductFields } from '../domain/catalogItem.ts';
import type { CatalogCurrency } from '../domain/catalogPrice.ts';
import type { SourceKind } from '../import/catalogFile.ts';
import {
  readBoolean,
  readCurrency,
  readInteger,
  readNullableString,
  readPhoto,
  readPrice,
  readString,
  unexpected,
} from './catalogRecords.ts';

/**
 * SQL of the business catalog (business-catalog spec; add-catalog-api design D-1, D-6, D-7, and D-12;
 * add-product-photos design D-23).
 * Every value is a named string parameter, since `database.ts` sends only strings, and every id comes from
 * the caller, never from a request body. Values that may be null travel as one JSON parameter.
 */

// `imported_at` is formatted in SQL as ISO 8601 UTC with milliseconds, as `businessRepository.ts` does.
const IMPORTED_AT = `to_char(draft.imported_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

// Design D-1: the open draft is discarded in its own statement, before the new one is inserted. In one `WITH`
// statement the two could run in either order, and the open draft index would refuse the new draft.
const DISCARD_OPEN_DRAFT_SQL = `
UPDATE catalog_imports SET status = 'discarded'
WHERE business_id = CAST(:businessId AS uuid) AND status = 'draft'
`;

// The products travel as one JSON list. Each carries its position, since the manual does not promise that
// `jsonb_to_recordset` keeps the order of the list (design, "Documentation checked on 2026-12-02").
// Inserting from `new_import` writes the products only when the import record was written, which needs an
// active business.
const INSERT_DRAFT_SQL = `
WITH new_import AS (
  INSERT INTO catalog_imports (business_id, status, source_kind, source_sha256, model, prompt_version, currency)
  SELECT business.id, 'draft', :sourceKind, :sourceSha256, :model, :promptVersion, :currency
  FROM businesses AS business
  WHERE business.id = CAST(:businessId AS uuid) AND business.is_active = true
  RETURNING id
),
new_items AS (
  INSERT INTO catalog_import_items (import_id, position, category, name, variant, price_text, price, price_note, description, photo)
  SELECT new_import.id, item.position, item.category, item.name, item.variant, item.price_text, item.price,
    item.price_note, item.description, item.photo
  FROM new_import
  CROSS JOIN jsonb_to_recordset(CAST(:items AS jsonb))
    AS item(position integer, category text, name text, variant text, price_text text, price numeric, price_note text, description text, photo text)
  RETURNING 1
)
SELECT new_import.id::text AS import_id, (SELECT count(*) FROM new_items)::integer AS product_count
FROM new_import
`;

const FIND_CATALOG_BUSINESS_SQL = `
SELECT
  business.name AS name,
  draft.id::text AS import_id,
  draft.revision AS revision,
  draft.currency AS currency,
  ${IMPORTED_AT} AS imported_at,
  (SELECT count(*) FROM catalog_import_items AS item WHERE item.import_id = draft.id)::integer AS product_count
FROM businesses AS business
LEFT JOIN catalog_imports AS draft ON draft.business_id = business.id AND draft.status = 'draft'
WHERE business.id = CAST(:businessId AS uuid) AND business.is_active = true
`;

// One statement, so the revision and the products are read from the same snapshot: the doubts and the
// fingerprint computed from them belong to that revision (design D-7). The price is the database's text,
// such as "2500.00", which the fingerprint uses as is (design D-12).
const FIND_DRAFT_SQL = `
SELECT
  draft.id::text AS import_id,
  draft.revision AS revision,
  draft.currency AS currency,
  ${IMPORTED_AT} AS imported_at,
  item.position AS position,
  item.category AS category,
  item.name AS name,
  item.variant AS variant,
  item.price_text AS price_text,
  item.price::text AS price,
  item.price_note AS price_note,
  item.description AS description,
  item.photo AS photo,
  item.excluded AS excluded,
  item.edited AS edited
FROM catalog_imports AS draft
JOIN businesses AS business ON business.id = draft.business_id AND business.is_active = true
LEFT JOIN catalog_import_items AS item ON item.import_id = draft.id
WHERE draft.business_id = CAST(:businessId AS uuid) AND draft.status = 'draft'
ORDER BY item.position
`;

// Design D-6: the revision is added first, only for the open draft of an active business that has a product at
// that position. The product's update reads that RETURNING, so it changes nothing when the revision was not
// added, such as for a draft published at the same moment. `price_text` is kept: it is the menu's text. `photo` is
// kept too, since it changes only with "Product photo update" (add-product-photos design D-10).
const SAVE_DRAFT_ITEM_SQL = `
WITH input AS (SELECT CAST(:item AS jsonb) AS p),
bumped AS (
  UPDATE catalog_imports AS draft SET revision = draft.revision + 1
  FROM businesses AS business
  WHERE draft.business_id = CAST(:businessId AS uuid)
    AND draft.status = 'draft'
    AND business.id = draft.business_id
    AND business.is_active = true
    AND EXISTS (
      SELECT 1 FROM catalog_import_items AS existing
      WHERE existing.import_id = draft.id AND existing.position = CAST(:position AS integer)
    )
  RETURNING draft.id
)
UPDATE catalog_import_items AS item SET
  category = input.p ->> 'category',
  name = input.p ->> 'name',
  variant = input.p ->> 'variant',
  price = (input.p ->> 'price')::numeric,
  price_note = input.p ->> 'priceNote',
  description = input.p ->> 'description',
  excluded = (input.p ->> 'excluded')::boolean,
  edited = true
FROM bumped, input
WHERE item.import_id = bumped.id AND item.position = CAST(:position AS integer)
RETURNING item.position AS position
`;

// Design D-7: publishing is one statement, since the Lambda cannot open a transaction. The import is marked as
// published only while it is the open draft of an active business at the revision the admin reviewed. The
// deletion and the insertion both read that RETURNING, so a stale revision changes no product. Every part runs
// on the same snapshot, so the deletion never sees the inserted rows.
const PUBLISH_DRAFT_SQL = `
WITH published AS (
  UPDATE catalog_imports AS draft SET
    status = 'published',
    content_sha256 = :contentSha256,
    published_at = CURRENT_TIMESTAMP
  FROM businesses AS business
  WHERE draft.business_id = CAST(:businessId AS uuid)
    AND draft.status = 'draft'
    AND draft.revision = CAST(:revision AS integer)
    AND business.id = draft.business_id
    AND business.is_active = true
  RETURNING draft.id, draft.business_id, draft.currency
),
removed AS (
  DELETE FROM products USING published WHERE products.business_id = published.business_id
),
inserted AS (
  INSERT INTO products (business_id, import_id, position, category, name, variant, price, price_note, currency, description, photo)
  SELECT published.business_id, published.id, item.position, item.category, item.name, item.variant, item.price,
    item.price_note, published.currency, item.description, item.photo
  FROM published JOIN catalog_import_items AS item ON item.import_id = published.id
  WHERE item.excluded = false
  RETURNING 1
)
SELECT (SELECT count(*) FROM inserted)::integer AS product_count
FROM published
`;

// One statement that tells "no active business" (no record) from "active with no catalog" (one record whose
// product columns are null). It reads only `products` and the business's id and state, never a staging row or
// a private column (business-catalog spec, "Public catalog").
const FIND_PUBLIC_CATALOG_SQL = `
SELECT
  product.id::text AS id,
  product.category AS category,
  product.name AS name,
  product.variant AS variant,
  product.price::text AS price,
  product.price_note AS price_note,
  product.currency AS currency,
  product.description AS description,
  product.photo AS photo
FROM businesses AS business
LEFT JOIN products AS product ON product.business_id = business.id
WHERE business.id = CAST(:businessId AS uuid) AND business.is_active = true
ORDER BY product.position
`;

// add-product-photos design D-23: the current products of an active business with the import that wrote them, its
// fingerprint, and whether `promote-catalog` wrote it. One publish writes every product under one import. The price
// is the database's text, which the fingerprint uses as is (design D-12).
const FIND_PUBLISHED_CATALOG_SQL = `
SELECT
  published.id::text AS import_id,
  published.content_sha256 AS content_sha256,
  published.promoted_from IS NOT NULL AS promoted,
  product.id::text AS id,
  product.position AS position,
  product.category AS category,
  product.name AS name,
  product.variant AS variant,
  product.price::text AS price,
  product.price_note AS price_note,
  product.currency AS currency,
  product.description AS description,
  product.photo AS photo
FROM businesses AS business
LEFT JOIN products AS product ON product.business_id = business.id
LEFT JOIN catalog_imports AS published ON published.id = product.import_id
WHERE business.id = CAST(:businessId AS uuid) AND business.is_active = true
ORDER BY product.position
`;

// add-product-photos design D-23: one statement, since the Lambda cannot open a transaction. The import gets the new
// fingerprint only while it still has the one the service read and every id is still one of its products, so a
// photo changed or a catalog published in between writes nothing, and the service reads again. A concurrent
// request that changed the import's row first makes this one see the new fingerprint, and match nothing. The
// products and the open draft change only through that RETURNING. The open draft's products of the same category
// and name get the photo too, and its revision is 1 higher, so a publish of the revision read before does not
// happen with a fingerprint that misses it. The products and the photo travel as one JSON parameter, since the
// photo may be null.
const SAVE_PUBLISHED_PHOTO_SQL = `
WITH input AS (
  SELECT
    ARRAY(
      SELECT CAST(element.id AS uuid) FROM jsonb_array_elements_text(CAST(:change AS jsonb) -> 'productIds') AS element(id)
    ) AS ids,
    CAST(:change AS jsonb) ->> 'photo' AS photo
),
fingerprinted AS (
  UPDATE catalog_imports AS published SET content_sha256 = :contentSha256
  FROM businesses AS business, input
  WHERE published.id = CAST(:importId AS uuid)
    AND published.business_id = CAST(:businessId AS uuid)
    AND published.content_sha256 = :previousContentSha256
    AND business.id = published.business_id
    AND business.is_active = true
    AND (
      SELECT count(*) FROM products AS product
      WHERE product.import_id = published.id
        AND product.business_id = published.business_id
        AND product.id = ANY (input.ids)
    ) = cardinality(input.ids)
  RETURNING published.id, published.business_id
),
changed AS (
  UPDATE products AS product SET photo = input.photo
  FROM fingerprinted, input
  WHERE product.business_id = fingerprinted.business_id
    AND product.import_id = fingerprinted.id
    AND product.id = ANY (input.ids)
  RETURNING product.category, product.name
),
draft_items AS (
  UPDATE catalog_import_items AS item SET photo = input.photo
  FROM catalog_imports AS draft, fingerprinted, input
  WHERE draft.business_id = fingerprinted.business_id
    AND draft.status = 'draft'
    AND item.import_id = draft.id
    AND EXISTS (
      SELECT 1 FROM changed
      WHERE changed.category IS NOT DISTINCT FROM item.category AND changed.name = item.name
    )
  RETURNING item.import_id
),
bumped AS (
  UPDATE catalog_imports AS draft SET revision = draft.revision + 1
  WHERE draft.id IN (SELECT import_id FROM draft_items)
  RETURNING draft.id
)
SELECT (SELECT count(*) FROM changed)::integer AS product_count
FROM fingerprinted
`;

export interface DraftSummary {
  importId: string;
  revision: number;
  currency: CatalogCurrency;
  /** ISO 8601 UTC with milliseconds. */
  importedAt: string;
  productCount: number;
}

/** An active business, with its open draft or `null`. */
export interface CatalogBusiness {
  name: string;
  draft: DraftSummary | null;
}

/** A product under review as stored, with its price also as the database's text, for the fingerprint. */
export interface StoredDraftItem extends DraftItem {
  /** The price as the database prints it, such as "2500.00", or `null`. */
  databasePrice: string | null;
  /** Always read from the row: its photo name or `null`. */
  photo: string | null;
}

export interface StoredDraft {
  importId: string;
  revision: number;
  currency: CatalogCurrency;
  /** ISO 8601 UTC with milliseconds. */
  importedAt: string;
  /** Ordered by position. */
  items: StoredDraftItem[];
}

export interface NewDraft {
  businessId: string;
  model: string;
  promptVersion: string;
  sourceKind: SourceKind;
  sourceSha256: string;
  currency: CatalogCurrency;
  products: DraftItem[];
}

/**
 * Opens a new draft with the products of a catalog file (business-catalog spec, "One open draft per business"
 * and "Import record for catalogs"). `execute` runs inside the import command's transaction. Returns `null`
 * when no active business has that id: the open draft may already be discarded, so the caller must roll back.
 */
export async function openDraft(
  execute: Execute,
  draft: NewDraft,
): Promise<{ importId: string; productCount: number } | null> {
  await execute(DISCARD_OPEN_DRAFT_SQL, { businessId: draft.businessId });
  const items = draft.products.map((product) => ({
    position: product.position,
    category: product.category,
    name: product.name,
    variant: product.variant,
    price_text: product.priceText,
    price: product.price,
    price_note: product.priceNote,
    description: product.description,
    photo: product.photo ?? null,
  }));
  const [record] = await execute(INSERT_DRAFT_SQL, {
    businessId: draft.businessId,
    model: draft.model,
    promptVersion: draft.promptVersion,
    sourceKind: draft.sourceKind,
    sourceSha256: draft.sourceSha256,
    currency: draft.currency,
    items: JSON.stringify(items),
  });
  if (record === undefined) {
    return null;
  }
  return { importId: readString(record, 'import_id'), productCount: readInteger(record, 'product_count') };
}

/**
 * The active business with its open draft's revision and number of products, or `null` when no active business
 * has that id. It tells `not_found` from `no_draft`, and a position outside the draft.
 */
export async function findCatalogBusiness(execute: Execute, businessId: string): Promise<CatalogBusiness | null> {
  const [record] = await execute(FIND_CATALOG_BUSINESS_SQL, { businessId });
  if (record === undefined) {
    return null;
  }
  const name = readString(record, 'name');
  if (record.import_id === null) {
    return { name, draft: null };
  }
  return {
    name,
    draft: {
      importId: readString(record, 'import_id'),
      revision: readInteger(record, 'revision'),
      currency: readCurrency(record, 'currency'),
      importedAt: readString(record, 'imported_at'),
      productCount: readInteger(record, 'product_count'),
    },
  };
}

/** The open draft of an active business with its products ordered by position, or `null` when there is none. */
export async function findDraft(execute: Execute, businessId: string): Promise<StoredDraft | null> {
  const records = await execute(FIND_DRAFT_SQL, { businessId });
  const [first] = records;
  if (first === undefined) {
    return null;
  }
  return {
    importId: readString(first, 'import_id'),
    revision: readInteger(first, 'revision'),
    currency: readCurrency(first, 'currency'),
    importedAt: readString(first, 'imported_at'),
    // A draft with no product gives one record whose product columns are null.
    items: records.filter((record) => record.position !== null).map(toStoredDraftItem),
  };
}

function toStoredDraftItem(record: Record<string, unknown>): StoredDraftItem {
  const price = readPrice(record, 'price');
  return {
    position: readInteger(record, 'position'),
    category: readNullableString(record, 'category'),
    name: readString(record, 'name'),
    variant: readNullableString(record, 'variant'),
    priceText: readNullableString(record, 'price_text'),
    price: price.amount,
    priceNote: readNullableString(record, 'price_note'),
    description: readNullableString(record, 'description'),
    photo: readPhoto(record, 'photo'),
    excluded: readBoolean(record, 'excluded'),
    edited: readBoolean(record, 'edited'),
    databasePrice: price.text,
  };
}

/**
 * Saves the admin's fields over one product of the open draft and adds 1 to its revision, in one statement
 * (business-catalog spec, "Saving a draft product"; design D-6). The caller passes fields already checked by
 * `savedProductFromFields`. Returns `false` when nothing was saved: no open draft of an active business, or no
 * product at that position.
 */
export async function saveDraftItem(
  execute: Execute,
  businessId: string,
  position: number,
  fields: SavedProductFields & { excluded: boolean },
): Promise<boolean> {
  const records = await execute(SAVE_DRAFT_ITEM_SQL, {
    businessId,
    position: String(position),
    item: JSON.stringify(fields),
  });
  return records.length > 0;
}

/**
 * Publishes the open draft at the revision the admin reviewed, in one statement (business-catalog spec,
 * "Publishing a catalog"; design D-7). `contentSha256` is the fingerprint the service computed from the draft
 * read at that revision. Returns `null` when no draft matched, which the service answers as `draft_changed`.
 */
export async function publishDraft(
  execute: Execute,
  publication: { businessId: string; revision: number; contentSha256: string },
): Promise<{ productCount: number } | null> {
  const [record] = await execute(PUBLISH_DRAFT_SQL, {
    businessId: publication.businessId,
    revision: String(publication.revision),
    contentSha256: publication.contentSha256,
  });
  return record === undefined ? null : { productCount: readInteger(record, 'product_count') };
}

/** A published product as the public catalog returns it (business-catalog spec, "Public catalog"). */
export interface PublicProduct {
  id: string;
  category: string | null;
  name: string;
  variant: string | null;
  price: number | null;
  priceNote: string | null;
  description: string | null;
  /** The stored name of its photo, or `null`. The frontend makes the address (add-product-photos design D-11). */
  photo: string | null;
}

export interface PublicCatalog {
  /** `null` when the business never published a catalog. */
  currency: CatalogCurrency | null;
  /** Ordered by position. */
  products: PublicProduct[];
}

/** The published catalog of an active business, or `null` when no active business has that id. */
export async function findPublicCatalog(execute: Execute, businessId: string): Promise<PublicCatalog | null> {
  const records = await execute(FIND_PUBLIC_CATALOG_SQL, { businessId });
  const [first] = records;
  if (first === undefined) {
    return null;
  }
  if (first.id === null) {
    return { currency: null, products: [] };
  }
  const currency = readCurrency(first, 'currency');
  const products = records.map((record) => {
    // A catalog has one currency, copied to every product when it was published.
    if (readCurrency(record, 'currency') !== currency) {
      throw unexpected('currency');
    }
    return {
      id: readString(record, 'id'),
      category: readNullableString(record, 'category'),
      name: readString(record, 'name'),
      variant: readNullableString(record, 'variant'),
      price: readPrice(record, 'price').amount,
      priceNote: readNullableString(record, 'price_note'),
      description: readNullableString(record, 'description'),
      photo: readPhoto(record, 'photo'),
    };
  });
  return { currency, products };
}

/** A published product as the photo route reads it: its id, and the values the fingerprint covers. */
export interface PublishedProduct extends FingerprintProduct {
  id: string;
  photo: string | null;
}

/** The current catalog of an active business, with the import that wrote it (add-product-photos design D-23). */
export interface PublishedCatalog {
  importId: string;
  contentSha256: string;
  /** Written by `promote-catalog`: its `promoted_from` is set (add-product-photos design D-24). */
  promoted: boolean;
  /** Ordered by position. */
  products: PublishedProduct[];
}

/**
 * The published catalog of an active business, with its import and fingerprint, or `{ published: null }` when it
 * never published one. `null` when no active business has that id.
 */
export async function findPublishedCatalog(
  execute: Execute,
  businessId: string,
): Promise<{ published: PublishedCatalog | null } | null> {
  const records = await execute(FIND_PUBLISHED_CATALOG_SQL, { businessId });
  const [first] = records;
  if (first === undefined) {
    return null;
  }
  if (first.id === null) {
    return { published: null };
  }
  const importId = readString(first, 'import_id');
  const products = records.map((record) => {
    // One publish writes every product of a business under one import.
    if (readString(record, 'import_id') !== importId) {
      throw unexpected('import_id');
    }
    return {
      id: readString(record, 'id'),
      position: readInteger(record, 'position'),
      category: readNullableString(record, 'category'),
      name: readString(record, 'name'),
      variant: readNullableString(record, 'variant'),
      price: readPrice(record, 'price').text,
      priceNote: readNullableString(record, 'price_note'),
      currency: readCurrency(record, 'currency'),
      description: readNullableString(record, 'description'),
      photo: readPhoto(record, 'photo'),
    };
  });
  return {
    published: {
      importId,
      contentSha256: readString(first, 'content_sha256'),
      promoted: readBoolean(first, 'promoted'),
      products,
    },
  };
}

/** A photo given to published products, with the fingerprint read before and the one computed with it. */
export interface PublishedPhotoUpdate {
  businessId: string;
  importId: string;
  previousContentSha256: string;
  contentSha256: string;
  /** Ids of products of that import, with no repetition. */
  productIds: string[];
  /** A stored photo name, or `null` to remove the photo. */
  photo: string | null;
}

/**
 * Gives a photo to published products, stores the new fingerprint, and gives the photo to the open draft's products
 * of the same category and name, in one statement (business-catalog spec, "Product photo update"; add-product-photos
 * design D-23). Returns `false` when nothing was written: the import, its fingerprint, or its products are no longer
 * the ones read, so the service reads again.
 */
export async function savePublishedPhoto(execute: Execute, update: PublishedPhotoUpdate): Promise<boolean> {
  const records = await execute(SAVE_PUBLISHED_PHOTO_SQL, {
    businessId: update.businessId,
    importId: update.importId,
    previousContentSha256: update.previousContentSha256,
    contentSha256: update.contentSha256,
    change: JSON.stringify({ productIds: update.productIds, photo: update.photo }),
  });
  return records.length > 0;
}
