import { describe, expect, it, vi } from 'vitest';
import { mergeResults, retrieve, type RetrievalDependencies } from '../../src/assistant/retrieval.ts';
import type { BusinessMatch, BusinessSummary, ProductMatch } from '../../src/repositories/hybridSearchRepository.ts';

// directory-assistant spec, "Retrieval before the answer"; add-directory-assistant design D-34. Every business and
// product here is invented.

const EMBEDDING = [0.1, 0.2];

function summary(id: string): BusinessSummary {
  return {
    id,
    name: `Negocio ${id}`,
    category: 'Comida',
    locationSummary: 'Local 3',
    hasPhysicalStore: true,
    description: null,
  };
}

function match(id: string): BusinessMatch {
  return { ...summary(id), openingHours: null, closedOn: null };
}

/** The product `id` of the business `businessId`. */
function product(id: string, businessId: string): ProductMatch {
  return {
    id,
    category: 'Pizzas',
    name: `Producto ${id}`,
    variant: null,
    description: null,
    price: 18000,
    priceNote: null,
    currency: 'COP',
    business: summary(businessId),
  };
}

/** The merged list as `business` or `business:product`, in order. */
function merged(businesses: string[], products: [id: string, businessId: string][]): string[] {
  return mergeResults(
    businesses.map(match),
    products.map(([id, businessId]) => product(id, businessId)),
  ).map(({ business, product: best }) => (best === null ? business.id : `${business.id}:${best.id}`));
}

describe('mergeResults', () => {
  it('keeps the order of the businesses when no product matched', () => {
    expect(merged(['a', 'b'], [])).toEqual(['a', 'b']);
  });

  it('finds a business only through its product (scenario "Retrieved businesses and products")', () => {
    expect(merged([], [['p', 'a'], ['q', 'b']])).toEqual(['a:p', 'b:q']);
  });

  it('gives a business its best product, once, however many matched', () => {
    expect(merged(['a'], [['p', 'a'], ['q', 'a'], ['r', 'a']])).toEqual(['a:p']);
  });

  it('puts a business found by both searches first', () => {
    // `nostra` is last in both lists, and still comes before each list's first.
    expect(merged(['other', 'nostra'], [['p', 'brasa'], ['q', 'nostra']])).toEqual(['nostra:q', 'other', 'brasa:p']);
  });

  it('puts the better place first among the businesses found by one search', () => {
    expect(merged(['a', 'b'], [['p', 'c'], ['q', 'c'], ['r', 'd']])).toEqual(['a', 'c:p', 'b', 'd:r']);
  });

  it('breaks a tie in favor of the business found by its own text', () => {
    expect(merged(['own'], [['p', 'through-product']])).toEqual(['own', 'through-product:p']);
  });

  it('keeps the order of the businesses when two of them tie in both lists', () => {
    expect(merged(['a', 'b'], [['q', 'b'], ['p', 'a']])).toEqual(['a:p', 'b:q']);
  });

  it('keeps 6 businesses', () => {
    expect(merged(['a', 'b', 'c', 'd', 'e', 'f', 'g'], [])).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('is empty when nothing is related (scenario "Nothing related")', () => {
    expect(merged([], [])).toEqual([]);
  });
});

describe('retrieve', () => {
  function setUp() {
    return {
      embed: vi.fn<RetrievalDependencies['embed']>(async () => [EMBEDDING]),
      searchBusinesses: vi.fn<RetrievalDependencies['searchBusinesses']>(async () => [match('a')]),
      searchProducts: vi.fn<RetrievalDependencies['searchProducts']>(async () => [product('p', 'a')]),
    };
  }

  it('embeds the question once, as a query', async () => {
    const dependencies = setUp();

    await retrieve('pizza hawaiana', dependencies);

    expect(dependencies.embed).toHaveBeenCalledExactlyOnceWith(['pizza hawaiana'], 'query');
  });

  it('searches businesses of any category, and products by relevance, with that embedding', async () => {
    const dependencies = setUp();

    await retrieve('pizza hawaiana', dependencies);

    const input = { text: 'pizza hawaiana', embedding: EMBEDDING };
    expect(dependencies.searchBusinesses).toHaveBeenCalledExactlyOnceWith({ ...input, category: '' });
    expect(dependencies.searchProducts).toHaveBeenCalledExactlyOnceWith({ ...input, order: 'relevance' });
  });

  it('returns both results merged', async () => {
    const [found, ...others] = await retrieve('pizza hawaiana', setUp());

    expect(found?.business.id).toBe('a');
    expect(found?.product?.id).toBe('p');
    expect(others).toEqual([]);
  });

  it('searches nothing when the question cannot be embedded', async () => {
    const dependencies = setUp();
    dependencies.embed.mockRejectedValue(new Error('no embedding'));

    await expect(retrieve('pizza hawaiana', dependencies)).rejects.toThrow('no embedding');

    expect(dependencies.searchBusinesses).not.toHaveBeenCalled();
    expect(dependencies.searchProducts).not.toHaveBeenCalled();
  });
});
