import type { BusinessSummary, ProductMatch } from '../repositories/hybridSearchRepository.ts';
import type { ToolDependencies } from './assistantTools.ts';

/**
 * What a run finds before it asks the model anything (directory-assistant spec, "Retrieval before the answer";
 * add-directory-assistant design D-34).
 */

const MAX_RETRIEVED = 6;

/** The usual constant of reciprocal rank fusion, as in the hybrid search (design D-3). */
const RANK_CONSTANT = 60;

/** A business related to the question, and its product that matched best, if one did. */
export interface RetrievedBusiness {
  business: BusinessSummary;
  product: ProductMatch | null;
}

export type RetrievalDependencies = Pick<ToolDependencies, 'embed' | 'searchBusinesses' | 'searchProducts'>;

/** What a row adds to its business's score, by its position in a ranked list: 0 is the first. */
function rankScore(position: number): number {
  return 1 / (RANK_CONSTANT + position + 1);
}

/**
 * Merges both ranked lists into the first 6 businesses. One found by its own text and through a product comes first,
 * since it adds up both scores.
 */
export function mergeResults(
  businesses: readonly BusinessSummary[],
  products: readonly ProductMatch[],
): RetrievedBusiness[] {
  const found = new Map<string, RetrievedBusiness & { score: number }>();
  for (const [position, business] of businesses.entries()) {
    found.set(business.id, { business, product: null, score: rankScore(position) });
  }
  for (const [position, product] of products.entries()) {
    const known = found.get(product.business.id);
    if (known === undefined) {
      found.set(product.business.id, { business: product.business, product, score: rankScore(position) });
    } else if (known.product === null) {
      found.set(product.business.id, { ...known, product, score: known.score + rankScore(position) });
    }
    // Any other product of a business that already has one ranks below it, so it adds nothing.
  }
  // The sort keeps the order of equal scores, and the businesses found by their own text went in first.
  return [...found.values()]
    .sort((left, right) => right.score - left.score)
    .slice(0, MAX_RETRIEVED)
    .map(({ business, product }) => ({ business, product }));
}

/** Embeds the question once, and searches the businesses and the products related to it. */
export async function retrieve(
  question: string,
  { embed, searchBusinesses, searchProducts }: RetrievalDependencies,
): Promise<RetrievedBusiness[]> {
  const [embedding] = await embed([question], 'query');
  if (embedding === undefined) {
    throw new Error('The embedding of the question is missing');
  }
  const input = { text: question, embedding };
  const [businesses, products] = await Promise.all([
    searchBusinesses({ ...input, category: '' }),
    searchProducts({ ...input, order: 'relevance' }),
  ]);
  return mergeResults(businesses, products);
}
