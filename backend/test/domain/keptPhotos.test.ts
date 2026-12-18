import { describe, expect, it } from 'vitest';
import type { DraftItem } from '../../src/domain/catalogItem.ts';
import { keepPublishedPhotos, type PublishedPhoto } from '../../src/domain/keptPhotos.ts';

// business-catalog spec, "Photos kept by an import"; add-product-photos design D-25. Every product and photo name
// here is invented.

const PHOTO = 'c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg';
const OTHER_PHOTO = '0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0.webp';

function item(overrides: Partial<DraftItem> = {}): DraftItem {
  return {
    position: 0,
    category: 'Postres',
    name: 'Napoleón',
    variant: null,
    priceText: '4.500',
    price: 4500,
    priceNote: null,
    description: null,
    excluded: false,
    edited: false,
    ...overrides,
  };
}

function published(overrides: Partial<PublishedPhoto> = {}): PublishedPhoto {
  return { category: 'Postres', name: 'Napoleón', photo: PHOTO, ...overrides };
}

const photosOf = (items: DraftItem[]) => items.map((product) => product.photo);

describe('keepPublishedPhotos', () => {
  it('keeps the photo of the same category and name, with the new price (scenario "A new menu over a catalog with photos")', () => {
    const kept = keepPublishedPhotos([item({ price: 5000, priceText: '5.000' })], [published()]);

    expect(kept).toEqual([item({ price: 5000, priceText: '5.000', photo: PHOTO })]);
  });

  it('gives it to every size, also one that is not published (scenario "A new size of the same product")', () => {
    const kept = keepPublishedPhotos(
      [item({ position: 0, variant: '1 Libra' }), item({ position: 1, variant: '1/2 Libra' })],
      [published()],
    );

    expect(photosOf(kept)).toEqual([PHOTO, PHOTO]);
  });

  it.each([
    ['another name', item({ name: 'Napoleon' })],
    ['another case', item({ name: 'napoleón' })],
    ['another category', item({ category: 'Tortas' })],
    ['no category', item({ category: null })],
  ])('gives no photo to a product with %s (scenario "A renamed or moved product")', (_case, product) => {
    expect(photosOf(keepPublishedPhotos([product], [published()]))).toEqual([null]);
  });

  it('matches a product with no category to a published one with no category', () => {
    expect(photosOf(keepPublishedPhotos([item({ category: null })], [published({ category: null })]))).toEqual([PHOTO]);
  });

  it('takes the first published row, by the order given, that has a photo', () => {
    const kept = keepPublishedPhotos(
      [item()],
      [published({ photo: null }), published({ photo: OTHER_PHOTO }), published({ photo: PHOTO })],
    );

    expect(photosOf(kept)).toEqual([OTHER_PHOTO]);
  });

  it('gives null when the published product has no photo, or the business never published', () => {
    expect(photosOf(keepPublishedPhotos([item()], [published({ photo: null })]))).toEqual([null]);
    expect(photosOf(keepPublishedPhotos([item()], []))).toEqual([null]);
  });

  it('does not change the products it was given', () => {
    const products = [item()];

    keepPublishedPhotos(products, [published()]);

    expect(products[0]).not.toHaveProperty('photo');
  });
});
