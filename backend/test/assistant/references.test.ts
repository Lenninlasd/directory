import { describe, expect, it } from 'vitest';
import { createReferences } from '../../src/assistant/references.ts';
import type { ProductMatch } from '../../src/repositories/hybridSearchRepository.ts';

// directory-assistant spec, "References"; add-directory-assistant design D-14. Every row here is invented.

function product(id: string, businessId: string): ProductMatch {
  return {
    id,
    category: 'Pizzas',
    name: 'Pizza hawaiana',
    variant: 'Mediana',
    description: null,
    price: 32000,
    priceNote: null,
    currency: 'COP',
    business: {
      id: businessId,
      name: 'Pizza Nostra',
      category: 'Restaurantes',
      locationSummary: 'Local 3',
      hasPhysicalStore: true,
      description: null,
    },
  };
}

describe('names of references', () => {
  it('numbers businesses and products separately, in order of first appearance', () => {
    const references = createReferences();

    expect(references.forBusiness('business-a')).toBe('B1');
    expect(references.forProduct(product('product-a', 'business-a'))).toBe('P1');
    expect(references.forBusiness('business-b')).toBe('B2');
    expect(references.forProduct(product('product-b', 'business-b'))).toBe('P2');
  });

  it('keeps the reference of a business and of a product that appear again', () => {
    const references = createReferences();
    references.forBusiness('business-a');
    references.forBusiness('business-b');
    references.forProduct(product('product-a', 'business-a'));

    expect(references.forBusiness('business-a')).toBe('B1');
    expect(references.forProduct(product('product-a', 'business-a'))).toBe('P1');
    expect(references.forBusiness('business-c')).toBe('B3');
    expect(references.forProduct(product('product-b', 'business-a'))).toBe('P2');
  });

  it('starts again at 1 in another run', () => {
    createReferences().forBusiness('business-a');

    expect(createReferences().forBusiness('business-b')).toBe('B1');
  });
});

describe('what a reference names', () => {
  it('gives the business of a business reference, with no product', () => {
    const references = createReferences();
    references.forBusiness('business-a');

    expect(references.resolve('B1')).toEqual({ businessId: 'business-a', product: null });
  });

  it('gives the product and the business of a product reference', () => {
    const references = createReferences();
    const hawaiian = product('product-a', 'business-a');
    references.forProduct(hawaiian);

    expect(references.resolve('P1')).toEqual({ businessId: 'business-a', product: hawaiian });
  });

  it.each(['B2', 'P1', 'B01', 'b1', 'business-a', 'toString', ''])('gives nothing for "%s"', (reference) => {
    const references = createReferences();
    references.forBusiness('business-a');

    expect(references.resolve(reference)).toBeUndefined();
  });
});
