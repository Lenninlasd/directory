import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from '../../../src/api/catalog.ts';
import { buildCatalogView, catalogHasPhotos, type CatalogSection } from '../../../src/features/store/catalogView.ts';

const PHOTO = 'c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg';
const OTHER_PHOTO = '0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0.webp';

let nextId = 0;

/** An invented product; only the fields a test cares about are given. */
function product(overrides: Partial<CatalogProduct> & Pick<CatalogProduct, 'name'>): CatalogProduct {
  nextId += 1;
  return {
    id: `product-${nextId}`,
    category: null,
    variant: null,
    price: 8000,
    priceNote: null,
    description: null,
    photo: null,
    ...overrides,
  };
}

/** The names of the products of each part of each section, for short assertions. */
function outline(sections: CatalogSection[]) {
  return sections.map((section) => ({
    section: section.name,
    parts: section.parts.map((part) => ({ part: part.name, items: part.items.map((item) => item.name) })),
  }));
}

// directory spec, "Store page catalog"; add-store-page design D-8.
describe('buildCatalogView', () => {
  it('returns no section for an empty catalog', () => {
    expect(buildCatalogView([])).toEqual([]);
  });

  it('groups "Section / Part" categories into sections and parts in order of first appearance', () => {
    const view = buildCatalogView([
      product({ name: 'Limonada', category: 'Bebidas / Frías' }),
      product({ name: 'Flan', category: 'Postres' }),
      product({ name: 'Tinto', category: 'Bebidas / Calientes' }),
      product({ name: 'Jugo de mora', category: 'Bebidas / Frías' }),
    ]);

    expect(outline(view)).toEqual([
      {
        section: 'Bebidas',
        parts: [
          { part: 'Frías', items: ['Limonada', 'Jugo de mora'] },
          { part: 'Calientes', items: ['Tinto'] },
        ],
      },
      { section: 'Postres', parts: [{ part: null, items: ['Flan'] }] },
    ]);
  });

  it('keeps the rest of the category after the first " / " as the part', () => {
    const view = buildCatalogView([product({ name: 'Malteada', category: 'Bebidas / Frías / Con leche' })]);

    expect(outline(view)).toEqual([{ section: 'Bebidas', parts: [{ part: 'Frías / Con leche', items: ['Malteada'] }] }]);
  });

  it('keeps products of a section without a part in the place of their first appearance', () => {
    const view = buildCatalogView([
      product({ name: 'Agua', category: 'Bebidas' }),
      product({ name: 'Limonada', category: 'Bebidas / Frías' }),
      product({ name: 'Soda', category: 'Bebidas' }),
    ]);

    expect(outline(view)).toEqual([
      {
        section: 'Bebidas',
        parts: [
          { part: null, items: ['Agua', 'Soda'] },
          { part: 'Frías', items: ['Limonada'] },
        ],
      },
    ]);
  });

  it('numbers sections with two digits and counts every catalog product, each size as one', () => {
    const view = buildCatalogView([
      product({ name: 'Jugo natural', variant: 'Lulo', category: 'Bebidas' }),
      product({ name: 'Jugo natural', variant: 'Mora', category: 'Bebidas' }),
      product({ name: 'Flan', category: 'Postres' }),
    ]);

    expect(view.map(({ number, name, count }) => ({ number, name, count }))).toEqual([
      { number: '01', name: 'Bebidas', count: 2 },
      { number: '02', name: 'Postres', count: 1 },
    ]);
  });

  it('puts products with no category in the section "Otros", in the place of their first appearance', () => {
    const view = buildCatalogView([
      product({ name: 'Limonada', category: 'Bebidas' }),
      product({ name: 'Bolsa', category: null }),
      product({ name: 'Flan', category: 'Postres' }),
      product({ name: 'Hielo', category: null }),
    ]);

    expect(outline(view)).toEqual([
      { section: 'Bebidas', parts: [{ part: null, items: ['Limonada'] }] },
      { section: 'Otros', parts: [{ part: null, items: ['Bolsa', 'Hielo'] }] },
      { section: 'Postres', parts: [{ part: null, items: ['Flan'] }] },
    ]);
  });

  it('shows the sizes of a product as one product with a row per variant, each with its own product', () => {
    const lulo = product({ name: 'Jugo natural', variant: 'Lulo', price: 7000 });
    const mora = product({ name: 'Jugo natural', variant: 'Mora', price: 7500 });

    const [item] = buildCatalogView([lulo, mora])[0]?.parts[0]?.items ?? [];

    expect(item?.name).toBe('Jugo natural');
    expect(item?.rows.map((row) => ({ label: row.label, product: row.product }))).toEqual([
      { label: 'Lulo', product: lulo },
      { label: 'Mora', product: mora },
    ]);
  });

  it('joins names that differ only in case, accents, or spaces, and shows the first name', () => {
    const view = buildCatalogView([
      product({ name: 'Limonada de coco', description: 'Grande' }),
      product({ name: 'LIMONADA  DE  COCO', description: 'Pequeña' }),
      product({ name: 'Limonada de cocó', description: 'Mediana' }),
    ]);

    const items = view[0]?.parts[0]?.items ?? [];
    expect(items).toHaveLength(1);
    expect(items[0]?.name).toBe('Limonada de coco');
    expect(items[0]?.rows).toHaveLength(3);
  });

  it('keeps the same name in two parts apart', () => {
    const view = buildCatalogView([
      product({ name: 'Limonada', category: 'Bebidas / Frías' }),
      product({ name: 'Limonada', category: 'Bebidas / Para llevar' }),
    ]);

    expect(outline(view)).toEqual([
      {
        section: 'Bebidas',
        parts: [
          { part: 'Frías', items: ['Limonada'] },
          { part: 'Para llevar', items: ['Limonada'] },
        ],
      },
    ]);
  });

  it('labels a row without a variant with its description, or with its name when it has none', () => {
    const view = buildCatalogView([
      product({ name: 'Arepa', variant: 'Sola' }),
      product({ name: 'Arepa', description: 'Con queso' }),
      product({ name: 'Arepa' }),
    ]);

    expect(view[0]?.parts[0]?.items[0]?.rows.map((row) => row.label)).toEqual(['Sola', 'Con queso', 'Arepa']);
  });

  it('shows a description shared by every row once, under the name, and labels rows without a variant by name', () => {
    const view = buildCatalogView([
      product({ name: 'Jugo natural', variant: 'Lulo', description: 'En agua o en leche' }),
      product({ name: 'Jugo natural', description: 'En agua o en leche' }),
    ]);

    const item = view[0]?.parts[0]?.items[0];
    expect(item?.description).toBe('En agua o en leche');
    expect(item?.rows.map((row) => ({ label: row.label, description: row.description }))).toEqual([
      { label: 'Lulo', description: null },
      { label: 'Jugo natural', description: null },
    ]);
  });

  it('shows differing descriptions on each row, without repeating one used as the label', () => {
    const view = buildCatalogView([
      product({ name: 'Jugo natural', variant: 'Lulo', description: 'Ácido' }),
      product({ name: 'Jugo natural', variant: 'Mora' }),
      product({ name: 'Jugo natural', description: 'Del día' }),
    ]);

    const item = view[0]?.parts[0]?.items[0];
    expect(item?.description).toBeNull();
    expect(item?.rows.map((row) => ({ label: row.label, description: row.description }))).toEqual([
      { label: 'Lulo', description: 'Ácido' },
      { label: 'Mora', description: null },
      { label: 'Del día', description: null },
    ]);
  });

  it('shows a product alone with its description under the name and its variant as the label', () => {
    const view = buildCatalogView([product({ name: 'Limonada', variant: 'Grande', description: 'Con hierbabuena' })]);

    const item = view[0]?.parts[0]?.items[0];
    expect(item?.description).toBe('Con hierbabuena');
    expect(item?.rows.map((row) => ({ label: row.label, description: row.description }))).toEqual([
      { label: 'Grande', description: null },
    ]);
  });

  it('gives a product alone and without a variant no row label', () => {
    const view = buildCatalogView([product({ name: 'Limonada' })]);

    expect(view[0]?.parts[0]?.items[0]?.rows.map((row) => row.label)).toEqual([null]);
  });
});

// directory spec, "Store page product photos"; add-product-photos design D-15.
describe('the photo of an item', () => {
  const photosOf = (products: CatalogProduct[]) =>
    buildCatalogView(products).flatMap((section) => section.parts.flatMap((part) => part.items.map((item) => item.photo)));

  it('is the photo of a product alone, or null', () => {
    expect(photosOf([product({ name: 'Limonada', photo: PHOTO }), product({ name: 'Tinto' })])).toEqual([PHOTO, null]);
  });

  it('is the first photo among the rows of a product with sizes (scenario "Sizes of a product")', () => {
    const view = photosOf([
      product({ name: 'Napoleón', variant: '1 Libra' }),
      product({ name: 'Napoleón', variant: '1/2 Libra', photo: PHOTO }),
      product({ name: 'Napoleón', variant: '1/4 Libra', photo: OTHER_PHOTO }),
    ]);

    expect(view).toEqual([PHOTO]);
  });

  it('is null when no row has a photo', () => {
    expect(photosOf([product({ name: 'Napoleón', variant: '1 Libra' }), product({ name: 'Napoleón', variant: '1/2 Libra' })])).toEqual([null]);
  });
});

describe('catalogHasPhotos', () => {
  it('tells whether any product of the catalog has a photo', () => {
    expect(catalogHasPhotos([product({ name: 'Limonada' }), product({ name: 'Tinto', photo: PHOTO })])).toBe(true);
    expect(catalogHasPhotos([product({ name: 'Limonada' }), product({ name: 'Tinto' })])).toBe(false);
    expect(catalogHasPhotos([])).toBe(false);
  });
});
