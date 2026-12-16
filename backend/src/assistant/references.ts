import type { ProductMatch } from '../repositories/hybridSearchRepository.ts';

// directory-assistant spec, "References"; add-directory-assistant design D-14.

/** What a reference names: a business, and the product when it is a product's reference. */
export interface ReferenceTarget {
  businessId: string;
  product: ProductMatch | null;
}

/** The references of one run: the only names the model has for businesses and products. */
export interface References {
  /** The reference of a business, such as `B1`: always the same one during the run. */
  forBusiness(businessId: string): string;
  /** The reference of a product, such as `P1`: always the same one during the run. */
  forProduct(product: ProductMatch): string;
  /** What a reference names, or `undefined` if the run never gave it. */
  resolve(reference: string): ReferenceTarget | undefined;
}

export function createReferences(): References {
  const businessReferences = new Map<string, string>();
  const productReferences = new Map<string, string>();
  const targets = new Map<string, ReferenceTarget>();

  function referenceOf(known: Map<string, string>, prefix: 'B' | 'P', id: string, target: ReferenceTarget): string {
    const existing = known.get(id);
    if (existing !== undefined) {
      return existing;
    }
    const reference = `${prefix}${known.size + 1}`;
    known.set(id, reference);
    targets.set(reference, target);
    return reference;
  }

  return {
    forBusiness: (businessId) => referenceOf(businessReferences, 'B', businessId, { businessId, product: null }),
    forProduct: (product) =>
      referenceOf(productReferences, 'P', product.id, { businessId: product.business.id, product }),
    resolve: (reference) => targets.get(reference),
  };
}
