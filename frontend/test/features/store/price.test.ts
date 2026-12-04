import { describe, expect, it } from 'vitest';
import { formatPrice, priceText } from '../../../src/features/store/price.ts';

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
