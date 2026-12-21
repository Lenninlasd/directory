/** A weekly opening range (directory spec, "Opening hours validity"). */
export interface OpeningHoursRange {
  /** 1 is Monday, 7 is Sunday. */
  dayOfWeek: number;
  /** `HH:MM`, 24-hour. */
  opens: string;
  /** `HH:MM`, 24-hour; `24:00` is midnight. */
  closes: string;
}

/** A business as returned by `GET /businesses` (directory spec, "Business list API"). */
export interface Business {
  id: string;
  name: string;
  category: string;
  locationSummary: string;
  hasPhysicalStore: boolean;
  /** Normalized digits with country code, or `null` when missing or invalid. */
  whatsappNumber: string | null;
  /** An `https` URL, or `null` when missing or invalid. */
  websiteUrl: string | null;
  /** Ranges sorted by day and opening time, or `[]` when missing or invalid. */
  openingHours: OpeningHoursRange[];
  /** A Google Maps link, or `null` when missing or invalid (directory spec, "Maps link validity"). */
  mapsUrl: string | null;
  /** Plain text, trimmed, or `null` when missing or invalid (directory spec, "Description validity"). */
  description: string | null;
  /** An Instagram profile link, or `null` when missing or invalid (directory spec, "Instagram link validity"). */
  instagramUrl: string | null;
  /** Whether the business has a published catalog, so its tile opens the store page (directory spec, "Business list API"). */
  hasCatalog: boolean;
  /**
   * The date the business was last closed for the day, as `YYYY-MM-DD`, or `null`. Past dates come too: only a date
   * equal to today in the directory's time zone closes the store (directory spec, "Store open status").
   */
  closedOn: string | null;
  /**
   * The name of its store address `/store/{name}`, or `null` when it has none and its store address is `/store/{id}`
   * (directory spec, "Business list API" and "Store page address").
   */
  storeName: string | null;
}

interface BusinessesResponse {
  businesses: Business[];
}

// VITE_API_BASE_URL is empty in local development, where the Vite dev server proxies `/businesses`.
export async function fetchBusinesses(): Promise<Business[]> {
  const response = await fetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/businesses`);
  if (!response.ok) {
    throw new Error(`GET /businesses failed with status ${response.status}`);
  }
  const body = (await response.json()) as BusinessesResponse;
  return body.businesses;
}
