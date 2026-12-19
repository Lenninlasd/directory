import type { Execute } from '../db/database.ts';
import type { BusinessRow } from '../domain/business.ts';
import { BUSINESS_ROW_COLUMNS, toBusinessRow } from './businessRepository.ts';
import { readBoolean, readString } from './catalogRecords.ts';
import { BUSINESS_MATCH_COLUMNS, CATEGORY_CONDITION, toBusinessMatch, type BusinessMatch } from './hybridSearchRepository.ts';

/**
 * SQL of the assistant that is not a search: its tools and its cards (directory-assistant spec, "Assistant tools" and
 * "Grounded citations"; add-directory-assistant design D-17 and D-19). Read-only, active businesses only, and no
 * private column.
 */

// `created_at` is formatted as in `businessRepository.ts`, so both give "Business order" the same dates.
const LIST_BUSINESSES_SQL = `
SELECT ${BUSINESS_MATCH_COLUMNS},
  to_char(business.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at
FROM businesses AS business
WHERE business.is_active = true
  AND ${CATEGORY_CONDITION}
`;

const FIND_BUSINESS_SQL = `
SELECT ${BUSINESS_MATCH_COLUMNS},
  EXISTS (SELECT 1 FROM products WHERE products.business_id = business.id) AS has_catalog
FROM businesses AS business
WHERE business.id = CAST(:id AS uuid) AND business.is_active = true
`;

export interface ListedBusiness extends BusinessMatch {
  createdAt: Date;
}

export interface BusinessDetail extends BusinessMatch {
  hasCatalog: boolean;
}

/** The active businesses of a category, or all of them when it is empty. The caller puts them in order. */
export async function listBusinesses(execute: Execute, category: string): Promise<ListedBusiness[]> {
  const records = await execute(LIST_BUSINESSES_SQL, { category: category.trim() });
  return records.map((record) => ({
    ...toBusinessMatch(record),
    createdAt: new Date(readString(record, 'created_at')),
  }));
}

/** One active business, or `null` when none has that id. */
export async function findBusiness(execute: Execute, id: string): Promise<BusinessDetail | null> {
  const [record] = await execute(FIND_BUSINESS_SQL, { id });
  return record === undefined ? null : { ...toBusinessMatch(record), hasCatalog: readBoolean(record, 'has_catalog') };
}

/**
 * The active businesses with these ids, in any order, with what "Business list API" needs. There is one parameter per
 * id, since a parameter is one string, never a list.
 */
export async function findCardRows(execute: Execute, ids: readonly string[]): Promise<BusinessRow[]> {
  if (ids.length === 0) {
    return [];
  }
  const parameters = Object.fromEntries(ids.map((id, index) => [`id${index}`, id]));
  const idList = Object.keys(parameters).map((name) => `CAST(:${name} AS uuid)`);
  const records = await execute(
    `
SELECT ${BUSINESS_ROW_COLUMNS}
FROM businesses
WHERE is_active = true AND id IN (${idList.join(', ')})
`,
    parameters,
  );
  return records.map(toBusinessRow);
}
