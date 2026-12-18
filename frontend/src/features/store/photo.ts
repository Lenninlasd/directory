/**
 * The address of a stored product photo (directory spec, "Store page product photos"; add-product-photos design D-11).
 * The API gives only the name, and this is the one place that knows where photos live: the site itself serves them,
 * and in local development the dev server sends them to the `dev` site (`DEV_PHOTOS_URL` in `vite.config.ts`).
 */
export function photoUrl(name: string): string {
  return `/photos/${name}`;
}
