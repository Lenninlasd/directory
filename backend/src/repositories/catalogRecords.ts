import type { CatalogCurrency } from '../domain/catalogPrice.ts';
import { isPhotoName } from '../domain/photoName.ts';

/**
 * Readers of the records the RDS Data API returns for the catalog tables, shared by `catalogRepository.ts` and
 * `catalogPromotionRepository.ts`. Each one throws on a value of another type. The error names the column, never
 * the value, since a value belongs to a menu.
 */

/** How PostgreSQL prints a non-negative `NUMERIC(12,2)`, such as "2500.00". */
const DATABASE_PRICE_TEXT = /^(?:0|[1-9]\d*)\.\d{2}$/;

export function unexpected(column: string): Error {
  return new Error(`Unexpected value for column ${column} in a catalog record`);
}

export function readString(record: Record<string, unknown>, column: string): string {
  const value = record[column];
  if (typeof value !== 'string') {
    throw unexpected(column);
  }
  return value;
}

export function readNullableString(record: Record<string, unknown>, column: string): string | null {
  return record[column] === null ? null : readString(record, column);
}

/** A whole number from 0, such as a position, a revision, or a count. */
export function readInteger(record: Record<string, unknown>, column: string): number {
  const value = record[column];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw unexpected(column);
  }
  return value;
}

export function readBoolean(record: Record<string, unknown>, column: string): boolean {
  const value = record[column];
  if (typeof value !== 'boolean') {
    throw unexpected(column);
  }
  return value;
}

export function readCurrency(record: Record<string, unknown>, column: string): CatalogCurrency {
  const value = record[column];
  if (value !== 'COP' && value !== 'EUR') {
    throw unexpected(column);
  }
  return value;
}

/**
 * A photo's stored name, or `null` (add-product-photos design D-10). The database already checks its form; this
 * keeps a malformed value from reaching a response or a fingerprint.
 */
export function readPhoto(record: Record<string, unknown>, column: string): string | null {
  const value = record[column];
  if (value === null) {
    return null;
  }
  if (!isPhotoName(value)) {
    throw unexpected(column);
  }
  return value;
}

/** A price as the database's text, such as "2500.00", and as a number for responses (add-catalog-api design D-12). */
export function readPrice(record: Record<string, unknown>, column: string): { text: string | null; amount: number | null } {
  const text = readNullableString(record, column);
  if (text !== null && !DATABASE_PRICE_TEXT.test(text)) {
    throw unexpected(column);
  }
  return { text, amount: text === null ? null : Number(text) };
}
