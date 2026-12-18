interface ImportMetaEnv {
  /** API origin, set at build time (spec 002 AC-4.4). Empty or unset in local development. */
  readonly VITE_API_BASE_URL?: string;
  /** The assistant API's origin, set at build time. Empty or unset in local development. */
  readonly VITE_ASSISTANT_URL?: string;
  /** `on` where the site accepts product photos, `dev` alone, set at build time (add-product-photos design D-24). */
  readonly VITE_PHOTO_UPLOADS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
