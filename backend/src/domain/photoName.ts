import { createHash } from 'node:crypto';

/**
 * The stored name of a product photo (business-catalog spec, "Photo upload"; add-product-photos design D-2): the
 * SHA-256 of its bytes as 64 lowercase hexadecimal characters, then `.jpg` or `.webp`. The same image always has
 * the same name, and a new image a new one, so a cached copy is never stale and anyone can check a file against
 * its name.
 *
 * The database keeps only this name. Migrations 015 and 016 repeat `PHOTO_NAME` in their `CHECK`, so the database
 * refuses what this module refuses (design D-10). `[.]` stands for the dot instead of `\.`, so PostgreSQL reads the
 * same pattern whatever its string settings.
 */
export const PHOTO_NAME = /^[0-9a-f]{64}[.](jpg|webp)$/;

export type PhotoFormat = 'jpg' | 'webp';

export function isPhotoName(value: unknown): value is string {
  return typeof value === 'string' && PHOTO_NAME.test(value);
}

/**
 * The name of some bytes in a format. The photo upload route names photos as they are stored (design D-22);
 * `promote-catalog` uses this to check that a copied file is the one its name says (design D-13).
 */
export function photoNameFor(bytes: Uint8Array, format: PhotoFormat): string {
  return `${createHash('sha256').update(bytes).digest('hex')}.${format}`;
}
