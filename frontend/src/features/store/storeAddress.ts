import type { Business } from '../../api/businesses.ts';
import { isBusinessId } from './useCatalog.ts';

/**
 * The business a store page address names (directory spec, "Store page address"; add-store-slugs design D-2, D-5): by
 * its id when the address is one, and otherwise by its store name. A store name never has a hyphen, so it never looks
 * like an id. Capital letters `A` to `Z` count as small ones, as in the store name command, which stores names in small
 * letters; `toLowerCase()` would also turn signs such as the Kelvin sign into an ASCII `k`. The address is not checked
 * against the rules of a name: one that breaks them is simply a name no business has.
 */
export function findStoreBusiness(businesses: readonly Business[], address: string): Business | null {
  if (isBusinessId(address)) {
    return businesses.find((business) => business.id === address) ?? null;
  }
  const storeName = address.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  return businesses.find((business) => business.storeName === storeName) ?? null;
}
