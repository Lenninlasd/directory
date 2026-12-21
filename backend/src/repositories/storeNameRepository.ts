import type { Execute } from '../db/database.ts';

/**
 * SQL of the store name command, run from the developer's machine in `dev` or `prod` (business-catalog spec, "Store
 * name command"; add-store-slugs design D-4). Every value is a named parameter. The database checks the form and the
 * uniqueness of a name (migration 017), so a write can still fail with a unique violation.
 */

export interface StoreNameBusiness {
  id: string;
  name: string;
  storeName: string | null;
  /** Published products, as `hasCatalog` of the business list (directory spec, "Business list API"). */
  hasCatalog: boolean;
}

const FIND_BUSINESS_SQL = `
SELECT
  id::text AS id,
  name AS name,
  store_name AS store_name,
  EXISTS (SELECT 1 FROM products WHERE products.business_id = businesses.id) AS has_catalog
FROM businesses
WHERE google_place_id = :googlePlaceId AND is_active = true
`;

// Every business, active or not: an inactive one keeps its name, and the column is unique across all of them.
const FIND_HOLDER_SQL = `
SELECT id::text AS id, name AS name
FROM businesses
WHERE store_name = :storeName
`;

// `is_active` in the UPDATE too, so a business deactivated after it was read is never written.
const WRITE_SQL = `
UPDATE businesses SET store_name = :storeName
WHERE id = CAST(:id AS uuid) AND is_active = true
RETURNING id::text AS id
`;

const REMOVE_SQL = `
UPDATE businesses SET store_name = NULL
WHERE id = CAST(:id AS uuid) AND is_active = true
RETURNING id::text AS id
`;

/** An error that names the column only, never its value. */
function unexpected(column: string): Error {
  return new Error(`Unexpected value for column ${column} in businesses record`);
}

function readString(record: Record<string, unknown>, column: string): string {
  const value = record[column];
  if (typeof value !== 'string') {
    throw unexpected(column);
  }
  return value;
}

function readNullableString(record: Record<string, unknown>, column: string): string | null {
  return record[column] === null ? null : readString(record, column);
}

function readBoolean(record: Record<string, unknown>, column: string): boolean {
  const value = record[column];
  if (typeof value !== 'boolean') {
    throw unexpected(column);
  }
  return value;
}

/** The active business with that place id, or `null` when there is none. */
export async function findStoreNameBusiness(execute: Execute, googlePlaceId: string): Promise<StoreNameBusiness | null> {
  const [record] = await execute(FIND_BUSINESS_SQL, { googlePlaceId });
  if (record === undefined) {
    return null;
  }
  return {
    id: readString(record, 'id'),
    name: readString(record, 'name'),
    storeName: readNullableString(record, 'store_name'),
    hasCatalog: readBoolean(record, 'has_catalog'),
  };
}

/** The business, active or not, that has this store name, or `null` when none has it. */
export async function findStoreNameHolder(
  execute: Execute,
  storeName: string,
): Promise<{ id: string; name: string } | null> {
  const [record] = await execute(FIND_HOLDER_SQL, { storeName });
  return record === undefined ? null : { id: readString(record, 'id'), name: readString(record, 'name') };
}

/** Gives one active business a store name. Returns `false` when it is no longer active, so nothing was written. */
export async function writeStoreName(execute: Execute, id: string, storeName: string): Promise<boolean> {
  return (await execute(WRITE_SQL, { id, storeName })).length > 0;
}

/** Takes the store name of one active business away. Returns `false` when it is no longer active. */
export async function removeStoreName(execute: Execute, id: string): Promise<boolean> {
  return (await execute(REMOVE_SQL, { id })).length > 0;
}
