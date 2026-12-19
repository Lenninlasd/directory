import type { Execute } from '../db/database.ts';
import {
  BUSINESS_TEXT_FIELDS,
  businessEmbeddingText,
  PRODUCT_TEXT_FIELDS,
  productEmbeddingText,
} from '../search/embeddingText.ts';
import { EMBEDDING_MODEL } from '../search/searchSettings.ts';
import { readNullableString, readString } from './catalogRecords.ts';
import { toVectorText } from './hybridSearchRepository.ts';

/**
 * SQL of the embeddings command (semantic-search spec, "Embeddings command"; add-directory-assistant design D-7).
 * It reads only ids and embedded fields, never a private field or a price, and never reads an embedding back.
 */

/** The tables whose rows hold an embedding. */
export type EmbeddedTable = 'businesses' | 'products';

/** A row to embed: its id, and the text that its embedding describes. */
export interface RowText {
  id: string;
  text: string;
}

function selectSql(table: EmbeddedTable, fields: readonly string[]): string {
  return `SELECT id::text AS id, ${fields.map((field) => `${field} AS ${field}`).join(', ')} FROM ${table}`;
}

/** The fields of a record as `embeddingText.ts` reads them. */
function readFields<Field extends string>(
  record: Record<string, unknown>,
  fields: readonly Field[],
): Record<Field, string | null> {
  return Object.fromEntries(fields.map((field) => [field, readNullableString(record, field)])) as Record<
    Field,
    string | null
  >;
}

/** Every business, active or not, so one that is reactivated already has its embedding. */
export async function findBusinessTexts(execute: Execute): Promise<RowText[]> {
  const records = await execute(selectSql('businesses', BUSINESS_TEXT_FIELDS));
  return records.map((record) => ({
    id: readString(record, 'id'),
    text: businessEmbeddingText(readFields(record, BUSINESS_TEXT_FIELDS)),
  }));
}

/** Every published product. Drafts live in another table. */
export async function findProductTexts(execute: Execute): Promise<RowText[]> {
  const records = await execute(selectSql('products', PRODUCT_TEXT_FIELDS));
  return records.map((record) => ({
    id: readString(record, 'id'),
    text: productEmbeddingText(readFields(record, PRODUCT_TEXT_FIELDS)),
  }));
}

/** Replaces the embedding of one row, with the name of the current model. */
export async function saveEmbedding(
  execute: Execute,
  table: EmbeddedTable,
  id: string,
  embedding: readonly number[],
): Promise<void> {
  await execute(
    `UPDATE ${table} SET embedding = CAST(:embedding AS vector), embedding_model = :model WHERE id = CAST(:id AS uuid)`,
    { id, embedding: toVectorText(embedding), model: EMBEDDING_MODEL },
  );
}
