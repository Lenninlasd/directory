import { describe, expect, it } from 'vitest';
import { formatPrice, orderTotalLine, orderTotalText, priceText } from '../../../src/features/store/price.ts';

const NBSP = ' ';

// directory spec, "Store page prices"; add-store-page design D-9.
describe('formatPrice', () => {
  it.each([
    ['COP', 8000, `$${NBSP}8.000`],
    ['COP', 1250000, `$${NBSP}1.250.000`],
    ['COP', 12500.5, `$${NBSP}12.500,50`],
    ['EUR', 9.5, `9,50${NBSP}€`],
    ['EUR', 1200.5, `1.200,50${NBSP}€`],
    ['COP', 0, 'Gratis'],
    ['EUR', 0, 'Gratis'],
  ] as const)('formats %s %d as %j', (currency, price, text) => {
    expect(formatPrice(price, currency)).toBe(text);
  });

  it('groups a four-digit price, unlike es-ES in Intl', () => {
    expect(formatPrice(1200, 'EUR')).toBe(`1.200,00${NBSP}€`);
  });

  it('shows cents of a peso price with two digits, and none for a round price', () => {
    expect(formatPrice(999.05, 'COP')).toBe(`$${NBSP}999,05`);
    expect(formatPrice(500, 'COP')).toBe(`$${NBSP}500`);
  });

  it('rounds to cents, so a binary fraction does not show', () => {
    expect(formatPrice(0.1 + 0.2, 'EUR')).toBe(`0,30${NBSP}€`);
  });
});

describe('priceText', () => {
  it('formats a price in the catalog currency', () => {
    expect(priceText({ price: 8000, priceNote: null }, 'COP')).toBe(`$${NBSP}8.000`);
  });

  it('shows the price note of a product with no price', () => {
    expect(priceText({ price: null, priceNote: 'Precio del día' }, 'COP')).toBe('Precio del día');
  });

  it('shows "Precio a consultar" for a product with no price and no note', () => {
    expect(priceText({ price: null, priceNote: null }, 'EUR')).toBe('Precio a consultar');
  });
});

// directory spec, "Store page order panel", scenario "The total", and "Store page accessibility", scenario "Order
// changes": the total of the panel and the bar, and on one line for the announcement (design D-22).
describe('orderTotalText and orderTotalLine', () => {
  it.each([
    ['2 × 8000 and 1 × 4500', { count: 3, total: 20500, hasUnpriced: false }, `$${NBSP}20.500`, null],
    [
      '2 × 8000 and 1 product with no price',
      { count: 3, total: 16000, hasUnpriced: true },
      `$${NBSP}16.000`,
      '+ lo que falta consultar',
    ],
    ['only products with no price', { count: 2, total: null, hasUnpriced: true }, 'Precio a consultar', null],
    ['only products at 0', { count: 2, total: 0, hasUnpriced: false }, 'Gratis', null],
  ])('writes the total of %s', (_order, summary, amount, pending) => {
    expect(orderTotalText(summary, 'COP')).toEqual({ amount, pending });
    expect(orderTotalLine(summary, 'COP')).toBe(pending === null ? amount : `${amount} ${pending}`);
  });

  it('uses the catalog currency', () => {
    expect(orderTotalLine({ count: 1, total: 9.5, hasUnpriced: true }, 'EUR')).toBe(
      `9,50${NBSP}€ + lo que falta consultar`,
    );
  });
});
