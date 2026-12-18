import { describe, expect, it } from 'vitest';
import {
  canonicalCatalogContent,
  contentFingerprint,
  type FingerprintProduct,
} from '../../src/domain/catalogFingerprint.ts';

// Business-catalog spec, "Content fingerprint"; add-catalog-api design D-8 and D-12, add-product-photos design D-12.
// Every product here is invented.

const panDeBono: FingerprintProduct = {
  position: 0,
  category: 'Panes',
  name: 'Pan de bono',
  variant: null,
  price: '2500.00',
  priceNote: null,
  currency: 'COP',
  description: null,
};
const sopaDelDia: FingerprintProduct = {
  position: 1,
  category: 'Almuerzos',
  name: 'Sopa del día',
  variant: null,
  price: null,
  priceNote: 'Precio del día',
  currency: 'COP',
  description: null,
};
const knownCatalog = [panDeBono, sopaDelDia];
const knownFingerprint = contentFingerprint(knownCatalog);

describe('scenario "A known catalog"', () => {
  it('builds the exact list of the spec', () => {
    expect(canonicalCatalogContent(knownCatalog)).toBe(
      '[[0,"Panes","Pan de bono",null,"2500.00",null,"COP",null],[1,"Almuerzos","Sopa del día",null,null,"Precio del día","COP",null]]',
    );
  });

  it('gives the exact fingerprint of the spec', () => {
    expect(knownFingerprint).toBe('d84e1e04ab3c93b78f9d6be4f6b3b2b63d902353e6aaa9e8078205e6ed2610ad');
  });
});

const PHOTO = 'c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg';
const OTHER_PHOTO = 'c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.webp';

describe('scenario "A known catalog with a photo"', () => {
  const withPhoto = [{ ...panDeBono, photo: PHOTO }, sopaDelDia];

  it('adds the photo name at the end of that product only', () => {
    expect(canonicalCatalogContent(withPhoto)).toBe(
      `[[0,"Panes","Pan de bono",null,"2500.00",null,"COP",null,"${PHOTO}"],[1,"Almuerzos","Sopa del día",null,null,"Precio del día","COP",null]]`,
    );
  });

  it('gives the exact fingerprint of the spec', () => {
    expect(contentFingerprint(withPhoto)).toBe('e9e3d55da5183d523796426d6f5481b8346a7fe03ed5d1113f5eff7a7bd2c7df');
  });
});

describe('scenario "Catalogs published before photos existed"', () => {
  it.each<[string, FingerprintProduct[]]>([
    ['left out', knownCatalog],
    ['null', [{ ...panDeBono, photo: null }, { ...sopaDelDia, photo: null }]],
  ])('keeps the fingerprint of a catalog without photos when the photo is %s', (_case, catalog) => {
    expect(canonicalCatalogContent(catalog)).toBe(canonicalCatalogContent(knownCatalog));
    expect(contentFingerprint(catalog)).toBe('d84e1e04ab3c93b78f9d6be4f6b3b2b63d902353e6aaa9e8078205e6ed2610ad');
  });
});

describe('scenario "Any visible change"', () => {
  it.each<[string, FingerprintProduct]>([
    ['position', { ...panDeBono, position: 2 }],
    ['category', { ...panDeBono, category: 'Panadería' }],
    ['category to null', { ...panDeBono, category: null }],
    ['name', { ...panDeBono, name: 'Pan de yuca' }],
    ['variant', { ...panDeBono, variant: 'Grande' }],
    ['price', { ...panDeBono, price: '2600.00' }],
    ['price to null', { ...panDeBono, price: null }],
    ['currency', { ...panDeBono, currency: 'EUR' }],
    ['description', { ...panDeBono, description: 'Recién horneado.' }],
  ])('changes when the %s of a product changes', (_field, changed) => {
    expect(contentFingerprint([changed, sopaDelDia])).not.toBe(knownFingerprint);
  });

  it('changes when the price note of a product changes', () => {
    expect(contentFingerprint([panDeBono, { ...sopaDelDia, priceNote: 'Según temporada' }])).not.toBe(knownFingerprint);
    expect(contentFingerprint([panDeBono, { ...sopaDelDia, priceNote: null }])).not.toBe(knownFingerprint);
  });

  it('changes when a photo is added, changed, or removed', () => {
    const withPhoto = contentFingerprint([{ ...panDeBono, photo: PHOTO }, sopaDelDia]);
    expect(withPhoto).not.toBe(knownFingerprint);
    expect(contentFingerprint([{ ...panDeBono, photo: OTHER_PHOTO }, sopaDelDia])).not.toBe(withPhoto);
    expect(contentFingerprint([panDeBono, { ...sopaDelDia, photo: PHOTO }])).not.toBe(withPhoto);
    expect(contentFingerprint([{ ...panDeBono, photo: null }, sopaDelDia])).toBe(knownFingerprint);
  });

  it('changes when the order of the products changes', () => {
    const swapped = [
      { ...panDeBono, position: 1 },
      { ...sopaDelDia, position: 0 },
    ];
    expect(contentFingerprint(swapped)).not.toBe(knownFingerprint);
  });

  it('changes when a product is removed or added', () => {
    expect(contentFingerprint([panDeBono])).not.toBe(knownFingerprint);
    const limonada: FingerprintProduct = { ...panDeBono, position: 2, category: 'Bebidas', name: 'Limonada', price: '8000.00' };
    expect(contentFingerprint([...knownCatalog, limonada])).not.toBe(knownFingerprint);
  });
});

describe('scenario "The same content in two environments"', () => {
  it('ignores ids, which differ between environments', () => {
    const inDev = [
      { ...panDeBono, id: '4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10', businessId: 'a6b1c2d3-0000-4000-8000-000000000001' },
      { ...sopaDelDia, id: '9a3d5e21-7c4b-4f0e-8b6a-2d1c0f9e8a77', businessId: 'a6b1c2d3-0000-4000-8000-000000000001' },
    ];
    const inProd = [
      { ...panDeBono, id: '0b7e9d4c-1f2a-4e3b-9c8d-7a6b5c4d3e2f', businessId: 'f0e1d2c3-0000-4000-8000-000000000002' },
      { ...sopaDelDia, id: '5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f', businessId: 'f0e1d2c3-0000-4000-8000-000000000002' },
    ];
    expect(contentFingerprint(inDev)).toBe(knownFingerprint);
    expect(contentFingerprint(inProd)).toBe(knownFingerprint);
  });

  it('orders the products by position, whatever order they are given in', () => {
    expect(contentFingerprint([sopaDelDia, panDeBono])).toBe(knownFingerprint);
  });

  it('keeps the gaps that excluded products leave in the positions', () => {
    const withGap = [panDeBono, { ...sopaDelDia, position: 2 }];
    expect(canonicalCatalogContent(withGap)).toContain('[2,"Almuerzos"');
    expect(contentFingerprint(withGap)).not.toBe(knownFingerprint);
  });
});

describe('the fingerprint', () => {
  it('is 64 lowercase hexadecimal characters', () => {
    expect(knownFingerprint).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('a price that is not the database text with two decimals', () => {
  it('accepts free as "0.00"', () => {
    expect(() => contentFingerprint([{ ...panDeBono, price: '0.00' }])).not.toThrow();
  });

  it.each(['2500.0', '2500', '2500.000', '2,500.00', '2500,00', ' 2500.00', '-1.00', ''])('refuses %j', (price) => {
    expect(() => contentFingerprint([{ ...panDeBono, price }])).toThrow(/position 0/);
  });

  it('names the position in the error message, never the price', () => {
    let message = '';
    try {
      contentFingerprint([{ ...panDeBono, price: '2500.0' }]);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/position 0/);
    expect(message).not.toContain('2500');
  });
});

describe('a photo that is not a stored name', () => {
  it.each(['', 'photos/napoleon.jpg', PHOTO.toUpperCase(), `${PHOTO.slice(0, 64)}.png`])('refuses %j', (photo) => {
    expect(() => contentFingerprint([{ ...panDeBono, photo }])).toThrow(/position 0/);
  });

  it('names the position in the error message, never the photo', () => {
    let message = '';
    try {
      contentFingerprint([{ ...panDeBono, photo: 'napoleon.jpg' }]);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/position 0/);
    expect(message).not.toContain('napoleon');
  });
});

describe('a position that is not a whole number from 0', () => {
  it.each([-1, 1.5, Number.NaN])('refuses %j', (position) => {
    expect(() => contentFingerprint([{ ...panDeBono, position }])).toThrow(/position/);
  });
});
