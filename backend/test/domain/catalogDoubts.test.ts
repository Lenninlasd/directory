import { describe, expect, it } from 'vitest';
import { reviewDraft } from '../../src/domain/catalogDoubts.ts';
import type { DraftItem } from '../../src/domain/catalogItem.ts';
import type { CatalogCurrency } from '../../src/domain/catalogPrice.ts';

// Business-catalog spec, "Price doubts" and "Reading the draft", scenario "Can it be published";
// add-catalog-api design D-3 and D-4. The rules come from catalog-lab/src/catalog_lab/score.py. Every
// product here is invented.

type ItemValues = Partial<Omit<DraftItem, 'position'>>;

/** A draft with one item per entry, at positions 0, 1, 2, ..., each a priced `COP` "Limonada" unless told otherwise. */
function draft(...entries: ItemValues[]): DraftItem[] {
  return entries.map((values, position) => ({
    position,
    category: 'Bebidas',
    name: 'Limonada',
    variant: null,
    priceText: '8.000',
    price: 8000,
    priceNote: null,
    description: null,
    excluded: false,
    edited: false,
    ...values,
  }));
}

function doubtsOf(currency: CatalogCurrency, ...entries: ItemValues[]) {
  return reviewDraft(draft(...entries), currency).doubts;
}

const noPriceNoText: ItemValues = { name: 'de mora', priceText: null, price: null };

describe('the doubts table', () => {
  it('gives no doubt to a price that matches its text', () => {
    expect(doubtsOf('COP', {})).toEqual([[]]);
  });

  it('missing_price: no price', () => {
    expect(doubtsOf('COP', { priceText: 'Precio del día', price: null, priceNote: 'Precio del día' })).toEqual([
      ['missing_price'],
    ]);
  });

  it('no_source: a price with no price text', () => {
    expect(doubtsOf('COP', { priceText: null })).toEqual([['no_source']]);
  });

  it('unverified: a price whose text gives no amount', () => {
    expect(doubtsOf('COP', { priceText: 'desde 8.000' })).toEqual([['unverified']]);
  });

  it('mismatch: a price that differs from the amount of its text', () => {
    expect(doubtsOf('COP', { price: 9000 })).toEqual([['mismatch']]);
  });

  it('unlikely: above 500 in EUR', () => {
    expect(doubtsOf('EUR', { priceText: '600 €', price: 600 })).toEqual([['unlikely']]);
    expect(doubtsOf('EUR', { priceText: '500 €', price: 500 })).toEqual([[]]);
  });

  it('unlikely: above 0 and under 1000, or with decimals, in COP', () => {
    expect(doubtsOf('COP', { priceText: null, price: 999, edited: true })).toEqual([['unlikely']]);
    expect(doubtsOf('COP', { priceText: null, price: 8000.5, edited: true })).toEqual([['unlikely']]);
    expect(doubtsOf('COP', { priceText: 'gratis', price: 0 })).toEqual([[]]);
  });

  it('half_name: no price, no price text, no description, and a priced neighbor in the same category', () => {
    expect(doubtsOf('COP', {}, noPriceNoText)).toEqual([[], ['half_name']]);
  });

  it('lists the doubts in the order of the table', () => {
    expect(doubtsOf('COP', { priceText: null, price: 500 })).toEqual([['no_source', 'unlikely']]);
    expect(doubtsOf('COP', { priceText: 'desde 500', price: 500 })).toEqual([['unverified', 'unlikely']]);
    expect(doubtsOf('COP', { priceText: '12 mil', price: 12 })).toEqual([['mismatch', 'unlikely']]);
  });

  it('compares amounts in cents', () => {
    expect(doubtsOf('EUR', { priceText: '120,50 €', price: 120.5 })).toEqual([[]]);
    expect(doubtsOf('EUR', { priceText: '9,90 €', price: 9.9 })).toEqual([[]]);
    expect(doubtsOf('EUR', { priceText: '9,90 €', price: 9.91 })).toEqual([['mismatch']]);
  });
});

describe('the spec scenarios', () => {
  it('"A price that matches its text": 12000 and "12 mil" in COP have no doubts', () => {
    expect(doubtsOf('COP', { priceText: '12 mil', price: 12000 })).toEqual([[]]);
  });

  it('"A conversion mistake": 12 and "12 mil" in COP have mismatch and unlikely', () => {
    expect(doubtsOf('COP', { priceText: '12 mil', price: 12 })).toEqual([['mismatch', 'unlikely']]);
  });

  it('"A price saved by the admin": 15000 saved over the text "12 mil" has no mismatch', () => {
    expect(doubtsOf('COP', { priceText: '12 mil', price: 15000, edited: true })).toEqual([[]]);
  });

  it('"Excluded products": their doubts are still shown', () => {
    expect(doubtsOf('COP', { price: 9000, excluded: true })).toEqual([['mismatch']]);
  });
});

describe('half_name', () => {
  it('looks at the product just before as well as just after', () => {
    expect(doubtsOf('COP', noPriceNoText, {})).toEqual([['half_name'], []]);
  });

  it('has no other doubt, not even missing_price', () => {
    expect(doubtsOf('COP', {}, noPriceNoText)[1]).toEqual(['half_name']);
  });

  it('needs the neighbor in the same category', () => {
    expect(doubtsOf('COP', { category: 'Jugos' }, noPriceNoText)).toEqual([[], ['missing_price']]);
  });

  it('treats two products with no category as the same category', () => {
    expect(doubtsOf('COP', { category: null }, { ...noPriceNoText, category: null })).toEqual([[], ['half_name']]);
  });

  it('needs the neighbor to have a price', () => {
    expect(doubtsOf('COP', noPriceNoText, noPriceNoText)).toEqual([['missing_price'], ['missing_price']]);
  });

  it('is not given to a product with a price text or a description', () => {
    expect(doubtsOf('COP', {}, { ...noPriceNoText, priceText: 'Consultar' })).toEqual([[], ['missing_price']]);
    expect(doubtsOf('COP', {}, { ...noPriceNoText, description: 'Con hielo.' })).toEqual([[], ['missing_price']]);
  });

  it('counts an excluded neighbor as no neighbor, and does not look past it', () => {
    expect(doubtsOf('COP', { excluded: true }, noPriceNoText)).toEqual([[], ['missing_price']]);
    expect(doubtsOf('COP', {}, { excluded: true }, noPriceNoText)).toEqual([[], [], ['missing_price']]);
  });
});

describe('a product saved by the admin', () => {
  it('has no mismatch, unverified, or no_source', () => {
    expect(doubtsOf('COP', { price: 9000, edited: true })).toEqual([[]]);
    expect(doubtsOf('COP', { priceText: 'desde 8.000', edited: true })).toEqual([[]]);
    expect(doubtsOf('COP', { priceText: null, edited: true })).toEqual([[]]);
  });

  it('keeps missing_price and unlikely', () => {
    expect(doubtsOf('COP', { price: null, priceNote: 'Según temporada', edited: true })).toEqual([['missing_price']]);
    expect(doubtsOf('EUR', { priceText: '600 €', price: 601, edited: true })).toEqual([['unlikely']]);
  });
});

describe('whether a draft can be published', () => {
  it('can be published when no product that is not excluded has mismatch, unverified, or no_source', () => {
    const review = reviewDraft(draft({}, { price: null, priceNote: 'Consultar' }, { price: 9000, excluded: true }), 'COP');
    expect(review.blockingPositions).toEqual([]);
    expect(review.canPublish).toBe(true);
  });

  it('lists the positions of the products that block it', () => {
    const review = reviewDraft(
      draft({}, { price: 9000 }, { priceText: null }, { priceText: 'desde 8.000' }, { priceText: '12 mil', price: 12 }),
      'COP',
    );
    expect(review.blockingPositions).toEqual([1, 2, 3, 4]);
    expect(review.canPublish).toBe(false);
  });

  it('is not blocked by missing_price, unlikely, or half_name', () => {
    const review = reviewDraft(
      draft({ price: 9000 }, noPriceNoText, { price: null }, { priceText: null, price: 500, edited: true }),
      'COP',
    );
    expect(review.doubts).toEqual([['mismatch'], ['half_name'], ['missing_price'], ['unlikely']]);
    expect(review.blockingPositions).toEqual([0]);
  });

  it('is never blocked by an excluded product', () => {
    const review = reviewDraft(draft({}, { price: 9000, excluded: true }), 'COP');
    expect(review.blockingPositions).toEqual([]);
    expect(review.canPublish).toBe(true);
  });

  it('cannot be published when every product is excluded', () => {
    const review = reviewDraft(draft({ excluded: true }, { excluded: true }), 'COP');
    expect(review.blockingPositions).toEqual([]);
    expect(review.canPublish).toBe(false);
  });

  it('cannot be published when it is empty', () => {
    expect(reviewDraft([], 'COP')).toEqual({ doubts: [], blockingPositions: [], canPublish: false });
  });

  it('reports positions as stored, not as indexes', () => {
    const items = draft({}, { price: 9000 }).map((item) => ({ ...item, position: item.position + 10 }));
    expect(reviewDraft(items, 'COP').blockingPositions).toEqual([11]);
  });
});
