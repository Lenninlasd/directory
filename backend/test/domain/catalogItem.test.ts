import { describe, expect, it } from 'vitest';
import {
  draftProductFromFile,
  readCatalogPrice,
  readOptionalCatalogText,
  readRequiredCatalogText,
  savedProductFromFields,
} from '../../src/domain/catalogItem.ts';

// Business-catalog spec, "Catalog file" and "Price note"; add-catalog-api design D-2 and D-5.
// Every product here is invented.

const validFileProduct = { name: 'Limonada', variant: null, priceText: '8.000', price: 8000, description: null };
const validSavedFields = {
  category: 'Bebidas',
  name: 'Limonada',
  variant: null,
  price: 8000,
  priceNote: null,
  description: null,
};

describe('readRequiredCatalogText', () => {
  it('accepts 120 characters after trimming and rejects 121', () => {
    expect(readRequiredCatalogText(` ${'a'.repeat(120)} `, 120)).toEqual({ valid: true, value: 'a'.repeat(120) });
    expect(readRequiredCatalogText('a'.repeat(121), 120)).toEqual({ valid: false });
  });

  it('accepts a description of 500 characters and rejects 501', () => {
    expect(readRequiredCatalogText('a'.repeat(500), 500)).toEqual({ valid: true, value: 'a'.repeat(500) });
    expect(readRequiredCatalogText('a'.repeat(501), 500)).toEqual({ valid: false });
  });

  it('returns the text trimmed', () => {
    expect(readRequiredCatalogText('  Limonada \n', 120)).toEqual({ valid: true, value: 'Limonada' });
  });

  it('counts Unicode characters, not UTF-16 code units', () => {
    expect(readRequiredCatalogText('ñ'.repeat(120), 120)).toEqual({ valid: true, value: 'ñ'.repeat(120) });
    expect(readRequiredCatalogText('🥐'.repeat(120), 120)).toEqual({ valid: true, value: '🥐'.repeat(120) });
    expect(readRequiredCatalogText('🥐'.repeat(121), 120)).toEqual({ valid: false });
  });

  it('rejects an empty text, a text of only spaces, null, and anything that is not text', () => {
    for (const value of ['', '   ', '\n\t', null, undefined, 12, true, ['Limonada'], { name: 'Limonada' }]) {
      expect(readRequiredCatalogText(value, 120)).toEqual({ valid: false });
    }
  });
});

describe('readOptionalCatalogText', () => {
  it('accepts null as no value', () => {
    expect(readOptionalCatalogText(null, 120)).toEqual({ valid: true, value: null });
  });

  it('follows the rules of a required text otherwise', () => {
    expect(readOptionalCatalogText(' Lulo ', 120)).toEqual({ valid: true, value: 'Lulo' });
    expect(readOptionalCatalogText('a'.repeat(121), 120)).toEqual({ valid: false });
    expect(readOptionalCatalogText('   ', 120)).toEqual({ valid: false });
    expect(readOptionalCatalogText(undefined, 120)).toEqual({ valid: false });
    expect(readOptionalCatalogText(5, 120)).toEqual({ valid: false });
  });
});

describe('readCatalogPrice', () => {
  it.each([
    [0, 0],
    [8000, 8000],
    [9.5, 9.5],
    [12.25, 12.25],
    [9999999999.99, 9999999999.99],
    [null, null],
  ])('accepts %j', (value, price) => {
    expect(readCatalogPrice(value)).toEqual({ valid: true, value: price });
  });

  it.each([10000000000, -1, -0.01, 1.005, Number.NaN, Number.POSITIVE_INFINITY, '8000', '8.000', undefined, true])(
    'rejects %j',
    (value) => {
      expect(readCatalogPrice(value)).toEqual({ valid: false });
    },
  );
});

describe('draftProductFromFile', () => {
  it('builds the draft product of a priced product, with no price note (scenario "A product with a price")', () => {
    expect(draftProductFromFile('Bebidas', validFileProduct)).toEqual({
      valid: true,
      product: {
        category: 'Bebidas',
        name: 'Limonada',
        variant: null,
        priceText: '8.000',
        price: 8000,
        priceNote: null,
        description: null,
      },
    });
  });

  it('gives a product with no price its price text as its note (scenario "A price that depends on the day")', () => {
    const result = draftProductFromFile('Almuerzos', {
      name: 'Sopa del día',
      variant: null,
      priceText: 'Precio del día',
      price: null,
      description: null,
    });
    expect(result).toEqual({
      valid: true,
      product: {
        category: 'Almuerzos',
        name: 'Sopa del día',
        variant: null,
        priceText: 'Precio del día',
        price: null,
        priceNote: 'Precio del día',
        description: null,
      },
    });
  });

  it('leaves the note empty when there is no price and no price text (scenario "No price and no text")', () => {
    const result = draftProductFromFile(null, { ...validFileProduct, priceText: null, price: null });
    expect(result).toEqual({
      valid: true,
      product: {
        category: null,
        name: 'Limonada',
        variant: null,
        priceText: null,
        price: null,
        priceNote: null,
        description: null,
      },
    });
  });

  it('stores every text trimmed, the note included', () => {
    const result = draftProductFromFile('Almuerzos', {
      name: ' Sopa del día ',
      variant: ' Grande ',
      priceText: ' Precio del día ',
      price: null,
      description: ' Con arroz. ',
    });
    expect(result).toEqual({
      valid: true,
      product: {
        category: 'Almuerzos',
        name: 'Sopa del día',
        variant: 'Grande',
        priceText: 'Precio del día',
        price: null,
        priceNote: 'Precio del día',
        description: 'Con arroz.',
      },
    });
  });

  it('accepts a description of 500 characters and rejects 501', () => {
    expect(draftProductFromFile(null, { ...validFileProduct, description: 'a'.repeat(500) }).valid).toBe(true);
    expect(draftProductFromFile(null, { ...validFileProduct, description: 'a'.repeat(501) })).toEqual({
      valid: false,
      fields: ['description'],
    });
  });

  it('lists every invalid field, by name only', () => {
    const result = draftProductFromFile(null, {
      name: '   ',
      variant: 'a'.repeat(121),
      priceText: 7,
      price: -1,
      description: '',
    });
    expect(result).toEqual({ valid: false, fields: ['name', 'variant', 'priceText', 'price', 'description'] });
  });
});

describe('savedProductFromFields', () => {
  it('returns the fields the admin saved, trimmed', () => {
    expect(savedProductFromFields({ ...validSavedFields, name: ' Limonada ', category: ' Bebidas ' })).toEqual({
      valid: true,
      product: validSavedFields,
    });
  });

  it('accepts a price note on a product with no price (scenario "Writing a price note")', () => {
    expect(savedProductFromFields({ ...validSavedFields, price: null, priceNote: 'Según temporada' })).toEqual({
      valid: true,
      product: { ...validSavedFields, price: null, priceNote: 'Según temporada' },
    });
  });

  it('refuses a product with both a price and a price note', () => {
    expect(savedProductFromFields({ ...validSavedFields, price: 8000, priceNote: 'Consultar' })).toEqual({
      valid: false,
      fields: ['priceNote'],
    });
  });

  it('applies the text limits to the category and the price note', () => {
    expect(savedProductFromFields({ ...validSavedFields, category: 'a'.repeat(121) })).toEqual({
      valid: false,
      fields: ['category'],
    });
    expect(savedProductFromFields({ ...validSavedFields, price: null, priceNote: 'a'.repeat(121) })).toEqual({
      valid: false,
      fields: ['priceNote'],
    });
    expect(savedProductFromFields({ ...validSavedFields, price: null, priceNote: 'a'.repeat(120) }).valid).toBe(true);
  });

  it('lists every invalid field, by name only', () => {
    const result = savedProductFromFields({
      category: '',
      name: null,
      variant: 4,
      price: 1.005,
      priceNote: '   ',
      description: 'a'.repeat(501),
    });
    expect(result).toEqual({
      valid: false,
      fields: ['category', 'name', 'variant', 'price', 'priceNote', 'description'],
    });
  });
});
