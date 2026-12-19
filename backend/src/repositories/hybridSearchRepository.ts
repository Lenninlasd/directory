import type { Execute } from '../db/database.ts';
import type { CatalogCurrency } from '../domain/catalogPrice.ts';
import { BUSINESS_TEXT_FIELDS, PRODUCT_TEXT_FIELDS } from '../search/embeddingText.ts';
import { EMBEDDING_MODEL, MIN_SIMILARITY } from '../search/searchSettings.ts';
import { readBoolean, readCurrency, readNullableString, readPrice, readString } from './catalogRecords.ts';

/**
 * SQL of the hybrid search (semantic-search spec, "Hybrid search"; add-directory-assistant design D-3 to D-5 and
 * D-17): one statement per target, the same for every input. Every value is a named string parameter, since
 * `database.ts` sends only strings.
 */

/** The text of a row that is searched by words: the same fields that are embedded (design D-2). */
function searchableDocument(alias: string, fields: readonly string[]): string {
  const columns = fields.map((field) => `${alias}.${field}`).join(', ');
  return `to_tsvector('spanish', unaccent(concat_ws(' ', ${columns})))`;
}

// The question's words are joined with OR. They are already Spanish stems, so the `simple` configuration keeps
// them as they are. A question with no words, such as one of stop words only, gives a null query, which matches
// no row (design D-4).
const QUESTION_CTE = `
question AS (
  SELECT
    CAST(:embedding AS vector) AS embedding,
    (
      SELECT to_tsquery('simple', string_agg(quote_literal(lexeme), ' | '))
      FROM unnest(tsvector_to_array(to_tsvector('spanish', unaccent(:text)))) AS lexeme
    ) AS word_query
)`;

// Ranks the rows of the CTE `searchable`, which each target defines. A row with no embedding, or with one of
// another model, is never compared, and can still be found by words (spec, "Missing or outdated embeddings").
const RANKING_CTES = `
meaning AS (
  SELECT compared.id, row_number() OVER (ORDER BY compared.distance, compared.id) AS place
  FROM (
    SELECT searchable.id, searchable.embedding <=> question.embedding AS distance
    FROM searchable CROSS JOIN question
    WHERE searchable.embedding_model = :model
  ) AS compared
  WHERE 1 - compared.distance >= CAST(:minSimilarity AS double precision)
  ORDER BY place
  LIMIT 50
),
words AS (
  SELECT
    searchable.id,
    row_number() OVER (
      ORDER BY ts_rank_cd(searchable.document, question.word_query) DESC, searchable.id
    ) AS place
  FROM searchable CROSS JOIN question
  WHERE searchable.document @@ question.word_query
  ORDER BY place
  LIMIT 50
),
merged AS (
  SELECT
    COALESCE(meaning.id, words.id) AS id,
    COALESCE(1.0 / (60 + meaning.place), 0) + COALESCE(1.0 / (60 + words.place), 0) AS score
  FROM meaning FULL OUTER JOIN words ON words.id = meaning.id
)`;

/** Keeps the rows of `business` of one category, as "Category filter" compares them. An empty one filters nothing. */
export const CATEGORY_CONDITION =
  "(:category = '' OR lower(unaccent(btrim(business.category))) = lower(unaccent(btrim(:category))))";

/**
 * The columns of `business` that `toBusinessMatch` reads. `opening_hours` and `closed_on` are read as text, as
 * `businessRepository.ts` does, and validated by the caller.
 */
export const BUSINESS_MATCH_COLUMNS = `
  business.id::text AS id,
  business.name AS name,
  business.category AS category,
  business.location_summary AS location_summary,
  business.has_physical_store AS has_physical_store,
  business.description AS description,
  business.opening_hours::text AS opening_hours,
  business.closed_on::text AS closed_on`;

const SEARCH_BUSINESSES_SQL = `
WITH ${QUESTION_CTE},
searchable AS (
  SELECT
    business.id,
    business.embedding,
    business.embedding_model,
    ${searchableDocument('business', BUSINESS_TEXT_FIELDS)} AS document
  FROM businesses AS business
  WHERE business.is_active = true
    AND ${CATEGORY_CONDITION}
),
${RANKING_CTES}
SELECT ${BUSINESS_MATCH_COLUMNS}
FROM merged
JOIN businesses AS business ON business.id = merged.id
ORDER BY merged.score DESC, business.id
`;

// With the order `price`, the rows with no price are left out and prices of different currencies are never mixed
// (design D-17). With any other order, the `CASE` expressions are null and only the score counts.
const SEARCH_PRODUCTS_SQL = `
WITH ${QUESTION_CTE},
searchable AS (
  SELECT
    product.id,
    product.embedding,
    product.embedding_model,
    ${searchableDocument('product', PRODUCT_TEXT_FIELDS)} AS document
  FROM products AS product
  JOIN businesses AS business ON business.id = product.business_id
  WHERE business.is_active = true
),
${RANKING_CTES}
SELECT
  product.id::text AS id,
  product.category AS category,
  product.name AS name,
  product.variant AS variant,
  product.description AS description,
  product.price::text AS price,
  product.price_note AS price_note,
  product.currency AS currency,
  business.id::text AS business_id,
  business.name AS business_name,
  business.category AS business_category,
  business.location_summary AS business_location_summary,
  business.has_physical_store AS business_has_physical_store,
  business.description AS business_description
FROM merged
JOIN products AS product ON product.id = merged.id
JOIN businesses AS business ON business.id = product.business_id
WHERE :order <> 'price' OR product.price IS NOT NULL
ORDER BY
  CASE WHEN :order = 'price' THEN (product.currency = 'COP') END DESC,
  CASE WHEN :order = 'price' THEN product.price END,
  CASE WHEN :order = 'price' THEN product.name END,
  merged.score DESC,
  product.id
`;

export interface SearchInput {
  /** The words to search for, as typed by the visitor or chosen by the model. */
  text: string;
  /** The embedding of that text, of the current model. */
  embedding: readonly number[];
}

/** What the assistant's context says about a business, found by itself or through one of its products. */
export interface BusinessSummary {
  id: string;
  name: string;
  category: string;
  locationSummary: string;
  hasPhysicalStore: boolean;
  description: string | null;
}

export interface BusinessMatch extends BusinessSummary {
  /** Raw JSON text of the `opening_hours` column; validated by the caller. */
  openingHours: string | null;
  /** Raw text of the `closed_on` date column; validated by the caller. */
  closedOn: string | null;
}

export type ProductOrder = 'relevance' | 'price';

export interface ProductMatch {
  id: string;
  category: string | null;
  name: string;
  variant: string | null;
  description: string | null;
  price: number | null;
  priceNote: string | null;
  currency: CatalogCurrency;
  business: BusinessSummary;
}

/** An embedding as the text pgvector reads, such as `[0.123457,-0.500000]`, with 6 decimals (design D-5). */
export function toVectorText(embedding: readonly number[]): string {
  return `[${embedding.map((number) => number.toFixed(6)).join(',')}]`;
}

function searchParameters({ text, embedding }: SearchInput): Record<string, string> {
  return {
    text,
    embedding: toVectorText(embedding),
    model: EMBEDDING_MODEL,
    minSimilarity: String(MIN_SIMILARITY),
  };
}

export function toBusinessMatch(record: Record<string, unknown>): BusinessMatch {
  return {
    id: readString(record, 'id'),
    name: readString(record, 'name'),
    category: readString(record, 'category'),
    locationSummary: readString(record, 'location_summary'),
    hasPhysicalStore: readBoolean(record, 'has_physical_store'),
    description: readNullableString(record, 'description'),
    openingHours: readNullableString(record, 'opening_hours'),
    closedOn: readNullableString(record, 'closed_on'),
  };
}

function toProductMatch(record: Record<string, unknown>): ProductMatch {
  return {
    id: readString(record, 'id'),
    category: readNullableString(record, 'category'),
    name: readString(record, 'name'),
    variant: readNullableString(record, 'variant'),
    description: readNullableString(record, 'description'),
    price: readPrice(record, 'price').amount,
    priceNote: readNullableString(record, 'price_note'),
    currency: readCurrency(record, 'currency'),
    business: {
      id: readString(record, 'business_id'),
      name: readString(record, 'business_name'),
      category: readString(record, 'business_category'),
      locationSummary: readString(record, 'business_location_summary'),
      hasPhysicalStore: readBoolean(record, 'business_has_physical_store'),
      description: readNullableString(record, 'business_description'),
    },
  };
}

/** The active businesses related to a text, most related first, only those of `category` when it is given. */
export async function searchBusinesses(
  execute: Execute,
  { category = '', ...input }: SearchInput & { category?: string },
): Promise<BusinessMatch[]> {
  const records = await execute(SEARCH_BUSINESSES_SQL, { ...searchParameters(input), category: category.trim() });
  return records.map(toBusinessMatch);
}

/**
 * The published products of active businesses related to a text, most related first. With the order `price`, only
 * those with a price, the ones in `COP` first, from the lowest price.
 */
export async function searchProducts(
  execute: Execute,
  { order = 'relevance', ...input }: SearchInput & { order?: ProductOrder },
): Promise<ProductMatch[]> {
  const records = await execute(SEARCH_PRODUCTS_SQL, { ...searchParameters(input), order });
  return records.map(toProductMatch);
}
