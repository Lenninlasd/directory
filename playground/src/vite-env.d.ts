interface ImportMetaEnv {
  /** API origin, set at build time (spec 002 AC-4.4). Empty or unset in local development. */
  readonly VITE_API_BASE_URL?: string;
  /** The assistant API's origin, as in the frontend. Unset here. */
  readonly VITE_ASSISTANT_URL?: string;
  /** Where the store sends test orders: a phone number or a WhatsApp username. Only in .env.development.local. */
  readonly VITE_ORDER_WHATSAPP?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
