import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from '../../../src/api/catalog.ts';
import {
  addUnit,
  orderLines,
  orderSummary,
  parseSavedOrder,
  productTitle,
  removeLine,
  removeUnit,
  type Order,
} from '../../../src/features/store/order.ts';

function product(id: string, name: string, price: number | null, variant: string | null = null): CatalogProduct {
  return { id, category: null, name, variant, price, priceNote: null, description: null, photo: null };
}

const limonada = product('limonada', 'Limonada', 8000);
const tinto = product('tinto', 'Tinto', 4500);
const sopa = product('sopa', 'Sopa del día', null);
const agua = product('agua', 'Agua de la casa', 0);
const mora = product('mora', 'Jugo natural', 7500, 'Mora');
const catalog = [limonada, tinto, sopa, agua, mora];

// directory spec, "Store page quantities"; add-store-page design D-20.
describe('addUnit and removeUnit', () => {
  it('go from 0 to 2 and back, and the product leaves the order at 0', () => {
    const one = addUnit({}, 'limonada');
    const two = addUnit(one, 'limonada');

    expect(one).toEqual({ limonada: 1 });
    expect(two).toEqual({ limonada: 2 });
    expect(removeUnit(two, 'limonada')).toEqual({ limonada: 1 });
    expect(removeUnit(one, 'limonada')).toEqual({});
  });

  it('never change the order they receive', () => {
    const order: Order = { limonada: 1 };

    addUnit(order, 'tinto');
    removeUnit(order, 'limonada');

    expect(order).toEqual({ limonada: 1 });
  });

  it('leave the order as it is when removing a product that is not in it', () => {
    expect(removeUnit({ limonada: 1 }, 'tinto')).toEqual({ limonada: 1 });
  });
});

describe('removeLine', () => {
  it('removes every unit of one product and keeps the others', () => {
    expect(removeLine({ limonada: 3, tinto: 1 }, 'limonada')).toEqual({ tinto: 1 });
  });
});

describe('productTitle', () => {
  it('is the name followed by the variant, or the name alone', () => {
    expect(productTitle(mora)).toBe('Jugo natural Mora');
    expect(productTitle(limonada)).toBe('Limonada');
  });
});

// directory spec, "Store page order panel" and "Store page order memory", scenario "A catalog published again".
describe('orderLines', () => {
  it('lists the lines in catalog order, with their units and amounts', () => {
    const lines = orderLines({ sopa: 1, limonada: 3 }, catalog);

    expect(lines).toEqual([
      { product: limonada, units: 3, amount: 24000 },
      { product: sopa, units: 1, amount: null },
    ]);
  });

  it('drops the ids that are no longer in the catalog', () => {
    expect(orderLines({ gone: 2, tinto: 1 }, catalog)).toEqual([{ product: tinto, units: 1, amount: 4500 }]);
  });
});

// directory spec, "Store page order panel", scenario "The total".
describe('orderSummary', () => {
  it('adds the units and the amounts of priced products', () => {
    expect(orderSummary(orderLines({ limonada: 2, tinto: 1 }, catalog))).toEqual({
      count: 3,
      total: 20500,
      hasUnpriced: false,
    });
  });

  it('flags products with no price, leaving them out of the total', () => {
    expect(orderSummary(orderLines({ limonada: 2, sopa: 1 }, catalog))).toEqual({
      count: 3,
      total: 16000,
      hasUnpriced: true,
    });
  });

  it('has no total when no product has a price', () => {
    expect(orderSummary(orderLines({ sopa: 2 }, catalog))).toEqual({ count: 2, total: null, hasUnpriced: true });
  });

  it('totals 0 when every product is at 0', () => {
    expect(orderSummary(orderLines({ agua: 2 }, catalog))).toEqual({ count: 2, total: 0, hasUnpriced: false });
  });

  it('totals 0 with products to ask when the priced products are at 0', () => {
    expect(orderSummary(orderLines({ agua: 1, sopa: 1 }, catalog))).toEqual({ count: 2, total: 0, hasUnpriced: true });
  });

  it('is empty for an empty order', () => {
    expect(orderSummary([])).toEqual({ count: 0, total: null, hasUnpriced: false });
  });
});

// directory spec, "Store page order memory"; add-store-page design D-20.
describe('parseSavedOrder', () => {
  it('accepts an object of positive integer units', () => {
    expect(parseSavedOrder('{"id":2}')).toEqual({ id: 2 });
    expect(parseSavedOrder('{"a":1,"b":12}')).toEqual({ a: 1, b: 12 });
  });

  it.each([
    ['nothing stored', null],
    ['invalid JSON', '{"id":'],
    ['an array', '[2]'],
    ['null', 'null'],
    ['a number', '2'],
    ['zero units', '{"id":0}'],
    ['negative units', '{"id":-1}'],
    ['decimal units', '{"id":1.5}'],
    ['units that are not a number', '{"id":"2"}'],
    ['one bad entry among good ones', '{"a":1,"b":"x"}'],
  ])('returns an empty order for %s', (_case, text) => {
    expect(parseSavedOrder(text)).toEqual({});
  });
});
