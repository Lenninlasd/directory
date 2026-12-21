import type { Business, BusinessRow } from '../domain/business.ts';
import { normalizeDescription } from '../domain/description.ts';
import { normalizeInstagramUrl } from '../domain/instagramUrl.ts';
import { normalizeMapsUrl } from '../domain/mapsUrl.ts';
import { normalizeOpeningHours } from '../domain/openingHours.ts';
import { normalizeWebsiteUrl } from '../domain/websiteUrl.ts';
import { normalizeWhatsappNumber } from '../domain/whatsappNumber.ts';

export type FindActiveBusinessRows = () => Promise<BusinessRow[]>;

const spanishCollator = new Intl.Collator('es');

type OrderedBusiness = Pick<BusinessRow, 'id' | 'name' | 'createdAt'>;

/** Newest first, then name with Spanish rules, then id (spec 001 FR-5, plan 001 section 4). */
export function compareBusinessOrder(left: OrderedBusiness, right: OrderedBusiness): number {
  const byCreation = right.createdAt.getTime() - left.createdAt.getTime();
  if (byCreation !== 0) {
    return byCreation;
  }
  const byName = spanishCollator.compare(left.name, right.name);
  if (byName !== 0) {
    return byName;
  }
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real `YYYY-MM-DD` date passes unchanged; anything else is `null` (add-store-open-status design D-2). */
function normalizeClosedOn(value: string | null): string | null {
  const match = value === null ? null : CALENDAR_DATE_PATTERN.exec(value);
  if (!match) {
    return null;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const isRealDate = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isRealDate ? value : null;
}

/** A stored row as the API returns it, with each raw value validated. */
export function toBusiness(row: BusinessRow): Business {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    locationSummary: row.locationSummary,
    hasPhysicalStore: row.hasPhysicalStore,
    whatsappNumber: normalizeWhatsappNumber(row.whatsappNumber),
    websiteUrl: normalizeWebsiteUrl(row.websiteUrl),
    openingHours: normalizeOpeningHours(row.openingHours),
    mapsUrl: normalizeMapsUrl(row.mapsUrl),
    description: normalizeDescription(row.description),
    instagramUrl: normalizeInstagramUrl(row.instagramUrl),
    hasCatalog: row.hasCatalog,
    closedOn: normalizeClosedOn(row.closedOn),
    storeName: row.storeName,
  };
}

export async function listActiveBusinesses(findRows: FindActiveBusinessRows): Promise<Business[]> {
  const rows = await findRows();
  return [...rows].sort(compareBusinessOrder).map(toBusiness);
}
