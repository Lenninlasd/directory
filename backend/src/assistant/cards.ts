import type { Business, BusinessRow } from '../domain/business.ts';
import type { ProductMatch } from '../repositories/hybridSearchRepository.ts';
import { toBusiness } from '../services/businessService.ts';
import type { ReferenceTarget } from './references.ts';

/**
 * The cards of a run, built from stored rows and never from the model's text (directory-assistant spec, "Grounded
 * citations"; add-directory-assistant design D-19).
 */

const MAX_CARDS = 5;

type CardBusiness = Pick<
  Business,
  | 'id'
  | 'name'
  | 'category'
  | 'locationSummary'
  | 'hasPhysicalStore'
  | 'whatsappNumber'
  | 'hasCatalog'
  | 'openingHours'
  | 'closedOn'
  | 'storeName'
>;

type CardProduct = Pick<ProductMatch, 'id' | 'name' | 'variant' | 'price' | 'priceNote' | 'currency'>;

export interface Card extends CardBusiness {
  product: CardProduct | null;
}

/** Reads the active businesses with these ids, in any order. */
export type FindCardRows = (ids: readonly string[]) => Promise<BusinessRow[]>;

function toCard(row: BusinessRow, product: ProductMatch | null): Card {
  const business = toBusiness(row);
  return {
    id: business.id,
    name: business.name,
    category: business.category,
    locationSummary: business.locationSummary,
    hasPhysicalStore: business.hasPhysicalStore,
    whatsappNumber: business.whatsappNumber,
    hasCatalog: business.hasCatalog,
    openingHours: business.openingHours,
    closedOn: business.closedOn,
    storeName: business.storeName,
    product: product && {
      id: product.id,
      name: product.name,
      variant: product.variant,
      price: product.price,
      priceNote: product.priceNote,
      currency: product.currency,
    },
  };
}

/**
 * The cards of the first 5 businesses, cited or retrieved, in the order given, which names each business once. A
 * business that is no longer active has no row, so it gets no card.
 */
export async function buildCards(targets: readonly ReferenceTarget[], findRows: FindCardRows): Promise<Card[]> {
  const kept = targets.slice(0, MAX_CARDS);
  const rows = await findRows(kept.map(({ businessId }) => businessId));
  const rowsById = new Map(rows.map((row) => [row.id, row]));
  return kept.flatMap(({ businessId, product }) => {
    const row = rowsById.get(businessId);
    return row === undefined ? [] : [toCard(row, product)];
  });
}
