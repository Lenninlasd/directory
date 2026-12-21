/**
 * The store name of a business (business-catalog spec, "Store name"; add-store-slugs design D-1, D-2): the rules of
 * an Instagram username, 1 to 30 letters from `a` to `z`, digits, periods, or underscores, with no period at the
 * start or the end and no two periods together. A capital letter counts as the small one, and names are stored in
 * small letters. A name never has a hyphen, so it can never look like a business id.
 *
 * Migration 017 repeats both patterns in its `CHECK`, so the database refuses what this module refuses, a capital
 * letter included. `[.]` stands for the period instead of `\.`, so PostgreSQL reads the same pattern whatever its
 * string settings.
 */

/** The characters and the length of a stored name. */
export const STORE_NAME_FORM = /^[a-z0-9._]{1,30}$/;

/** A period at the start, at the end, or next to another, which a stored name must not have. */
export const STORE_NAME_PERIODS = /^[.]|[.]$|[.][.]/;

/**
 * The name as it is stored, from what a person typed, or `null` when it breaks the rules. Only `A` to `Z` are turned
 * into small letters: `toLowerCase()` would also turn signs such as the Kelvin sign into an ASCII `k`.
 */
export function toStoreName(text: string): string | null {
  const name = text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  return STORE_NAME_FORM.test(name) && !STORE_NAME_PERIODS.test(name) ? name : null;
}
