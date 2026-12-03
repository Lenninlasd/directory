import { describe, expect, it } from 'vitest';
import { checkCatalogFile, formatCatalogProblem, type CatalogFileProblem } from '../../src/import/catalogFile.ts';

// Business-catalog spec, "Catalog file" and "All or nothing for catalogs"; add-catalog-api design D-2 and D-5.
// Invented menus only.

type Json = Record<string, unknown>;

const MENU_SHA256 = 'a'.repeat(64);

function product(overrides: Json = {}): Json {
  return { name: 'Limonada', variant: null, priceText: '8.000', price: 8000, description: null, ...overrides };
}

function catalogFile(overrides: Json = {}, extraction: Json = {}): string {
  return JSON.stringify({
    model: 'example-model',
    promptVersion: 'v1',
    source: { kind: 'pdf', sha256: MENU_SHA256 },
    extraction: {
      isMenu: true,
      currency: 'COP',
      categories: [{ name: 'Bebidas', products: [product()] }],
      ...extraction,
    },
    ...overrides,
  });
}

function withCategories(...categories: Json[]): string {
  return catalogFile({}, { categories });
}

function problemsOf(text: string): CatalogFileProblem[] {
  const result = checkCatalogFile(text);
  if (result.valid) {
    throw new Error('Expected the file to be refused');
  }
  return result.problems;
}

function placesOf(text: string): string[] {
  return problemsOf(text).map((problem) => `${problem.position ?? 'file'}:${problem.field}`);
}

describe('a valid file', () => {
  it('returns the record values, the currency, and the draft products in file order', () => {
    const result = checkCatalogFile(
      catalogFile(
        { model: ' example-model ', promptVersion: ' v1 ' },
        {
          currency: 'COP',
          categories: [
            { name: 'Bebidas', products: [product(), product({ name: 'Jugo natural', variant: 'Lulo', priceText: '12 mil', price: 12000 })] },
            {
              name: 'Almuerzos',
              products: [product({ name: 'Sopa del día', priceText: 'Precio del día', price: null, description: 'Con arroz.' })],
            },
          ],
        },
      ),
    );
    expect(result).toEqual({
      valid: true,
      file: {
        model: 'example-model',
        promptVersion: 'v1',
        sourceKind: 'pdf',
        sourceSha256: MENU_SHA256,
        currency: 'COP',
        products: [
          {
            position: 0,
            category: 'Bebidas',
            name: 'Limonada',
            variant: null,
            priceText: '8.000',
            price: 8000,
            priceNote: null,
            description: null,
            excluded: false,
            edited: false,
          },
          {
            position: 1,
            category: 'Bebidas',
            name: 'Jugo natural',
            variant: 'Lulo',
            priceText: '12 mil',
            price: 12000,
            priceNote: null,
            description: null,
            excluded: false,
            edited: false,
          },
          {
            position: 2,
            category: 'Almuerzos',
            name: 'Sopa del día',
            variant: null,
            priceText: 'Precio del día',
            price: null,
            priceNote: 'Precio del día',
            description: 'Con arroz.',
            excluded: false,
            edited: false,
          },
        ],
      },
    });
  });

  it('accepts euros and every kind of source', () => {
    for (const kind of ['pdf', 'image', 'text']) {
      const result = checkCatalogFile(
        catalogFile({ source: { kind, sha256: MENU_SHA256 } }, { currency: 'EUR', categories: [{ name: null, products: [product({ priceText: '9,50 €', price: 9.5 })] }] }),
      );
      expect(result.valid).toBe(true);
    }
  });

  it('keeps a nested category name as written', () => {
    const result = checkCatalogFile(withCategories({ name: 'Bebidas / Frías', products: [product()] }));
    expect(result.valid && result.file.products[0]?.category).toBe('Bebidas / Frías');
  });

  it('accepts products under a null category', () => {
    const result = checkCatalogFile(withCategories({ name: null, products: [product()] }, { name: 'Postres', products: [product()] }));
    expect(result.valid && result.file.products.map((item) => item.category)).toEqual([null, 'Postres']);
  });

  it('accepts a category with no products when the file has others', () => {
    expect(checkCatalogFile(withCategories({ name: 'Vacía', products: [] }, { name: 'Bebidas', products: [product()] })).valid).toBe(true);
  });
});

describe('scenario "Fields of the file"', () => {
  it('needs a model and a prompt version of 1 to 100 characters', () => {
    expect(checkCatalogFile(catalogFile({ model: 'm'.repeat(100), promptVersion: 'v'.repeat(100) })).valid).toBe(true);
    expect(placesOf(catalogFile({ model: 'm'.repeat(101), promptVersion: '  ' }))).toEqual(['file:model', 'file:promptVersion']);
    expect(placesOf(catalogFile({ model: 3, promptVersion: null }))).toEqual(['file:model', 'file:promptVersion']);
  });

  it('needs a source of kind pdf, image, or text', () => {
    expect(placesOf(catalogFile({ source: { kind: 'docx', sha256: MENU_SHA256 } }))).toEqual(['file:source.kind']);
    expect(placesOf(catalogFile({ source: 'pdf' }))).toEqual(['file:source']);
  });

  it('needs the SHA-256 of the menu as 64 lowercase hexadecimal characters', () => {
    for (const sha256 of ['A'.repeat(64), 'a'.repeat(63), 'g'.repeat(64), null]) {
      expect(placesOf(catalogFile({ source: { kind: 'pdf', sha256 } }))).toEqual(['file:source.sha256']);
    }
  });

  it('needs the extraction to be an object, and its categories a list of objects', () => {
    expect(placesOf(catalogFile({ extraction: [] }))).toEqual(['file:extraction']);
    expect(placesOf(catalogFile({}, { categories: {} }))).toEqual(['file:extraction.categories']);
    expect(placesOf(withCategories('Bebidas' as unknown as Json, { name: 'Postres', products: [product()] }))).toEqual([
      'file:extraction.categories[0]',
    ]);
    expect(placesOf(withCategories({ name: 'Bebidas', products: 'Limonada' }, { name: 'Postres', products: [product()] }))).toEqual([
      'file:extraction.categories[0].products',
    ]);
  });

  it('needs a category name of null or 1 to 120 characters', () => {
    expect(checkCatalogFile(withCategories({ name: 'c'.repeat(120), products: [product()] })).valid).toBe(true);
    expect(placesOf(withCategories({ name: 'c'.repeat(121), products: [product()] }))).toEqual(['file:extraction.categories[0].name']);
    expect(placesOf(withCategories({ name: ' ', products: [product()] }))).toEqual(['file:extraction.categories[0].name']);
  });

  it('applies the field rules of the products', () => {
    const text = withCategories({
      name: 'Bebidas',
      products: [product({ name: '', variant: 'v'.repeat(121), priceText: 8000, price: 1.005, description: 'd'.repeat(501) })],
    });
    expect(placesOf(text)).toEqual(['0:name', '0:variant', '0:priceText', '0:price', '0:description']);
  });

  it('needs every product to be an object', () => {
    expect(placesOf(withCategories({ name: 'Bebidas', products: [product(), 'Limonada'] }))).toEqual(['1:product']);
  });
});

describe('scenario "Not a menu"', () => {
  it('refuses a file whose extraction is not a menu', () => {
    expect(placesOf(catalogFile({}, { isMenu: false }))).toEqual(['file:extraction.isMenu']);
    expect(placesOf(catalogFile({}, { isMenu: 'true' }))).toEqual(['file:extraction.isMenu']);
  });
});

describe('scenario "No currency"', () => {
  it.each([null, 'USD', 'cop', ''])('refuses the currency %j', (currency) => {
    expect(placesOf(catalogFile({}, { currency }))).toEqual(['file:extraction.currency']);
  });
});

describe('scenario "An unknown or missing field"', () => {
  it('refuses a field that is not listed, at every level', () => {
    const text = JSON.stringify({
      model: 'example-model',
      promptVersion: 'v1',
      notes: 'x',
      source: { kind: 'pdf', sha256: MENU_SHA256, url: 'x' },
      extraction: {
        isMenu: true,
        currency: 'COP',
        language: 'es',
        categories: [{ name: 'Bebidas', id: 1, products: [product({ doubts: ['mismatch'] })] }],
      },
    });
    expect(placesOf(text)).toEqual([
      'file:notes',
      'file:source.url',
      'file:extraction.language',
      'file:extraction.categories[0].id',
      '0:doubts',
    ]);
  });

  it('refuses a field that is missing, at every level', () => {
    const text = JSON.stringify({
      promptVersion: 'v1',
      source: { kind: 'pdf' },
      extraction: {
        currency: 'COP',
        categories: [{ products: [{ name: 'Limonada', variant: null, priceText: '8.000', description: null }] }],
      },
    });
    expect(placesOf(text)).toEqual([
      'file:model',
      'file:source.sha256',
      'file:extraction.isMenu',
      'file:extraction.categories[0].name',
      '0:price',
    ]);
  });

  it('reports a missing field once, as missing', () => {
    const text = withCategories({ name: 'Bebidas', products: [{ name: 'Limonada', variant: null, priceText: '8.000', description: null }] });
    expect(problemsOf(text)).toEqual([{ position: 0, field: 'price', rule: 'is missing' }]);
  });
});

describe('scenario "Too many or no products"', () => {
  const many = (count: number) => Array.from({ length: count }, () => product());

  it('accepts 300 products in total', () => {
    expect(checkCatalogFile(withCategories({ name: 'A', products: many(150) }, { name: 'B', products: many(150) })).valid).toBe(true);
  });

  it('refuses more than 300 products in total', () => {
    expect(placesOf(withCategories({ name: 'A', products: many(150) }, { name: 'B', products: many(151) }))).toEqual([
      'file:extraction.categories',
    ]);
  });

  it('refuses a file with no product', () => {
    expect(placesOf(withCategories())).toEqual(['file:extraction.categories']);
    expect(placesOf(withCategories({ name: 'Bebidas', products: [] }))).toEqual(['file:extraction.categories']);
  });
});

describe('scenario "One invalid product" (All or nothing for catalogs)', () => {
  it('lists every invalid product with its position in the file, across categories', () => {
    const text = withCategories(
      { name: 'Bebidas', products: [product({ price: -1 }), product()] },
      { name: 'Postres', products: [product(), product({ name: '' }), product({ description: '' })] },
    );
    expect(placesOf(text)).toEqual(['0:price', '3:name', '4:description']);
  });
});

describe('the file itself', () => {
  it('refuses text that is not JSON, or JSON that is not an object', () => {
    expect(problemsOf('{ not json')).toEqual([{ position: null, field: 'file', rule: 'must be valid JSON' }]);
    expect(problemsOf('[]')).toEqual([{ position: null, field: 'file', rule: 'must be a JSON object' }]);
  });
});

describe('formatCatalogProblem', () => {
  it('writes one line per problem, with the position and the field', () => {
    expect(formatCatalogProblem({ position: 3, field: 'price', rule: 'must be null or a number' })).toBe(
      'Product at position 3, price: must be null or a number',
    );
    expect(formatCatalogProblem({ position: null, field: 'extraction.currency', rule: 'must be COP or EUR' })).toBe(
      'File, extraction.currency: must be COP or EUR',
    );
  });

  it('never writes a value of the file', () => {
    const text = catalogFile(
      { model: 'secret-model-name-'.repeat(10) },
      {
        currency: 'XYZ',
        categories: [
          { name: 'Categoría secreta '.repeat(10), products: [product({ name: 'Producto secreto '.repeat(10), price: 12345.678, priceText: 77 })] },
        ],
      },
    );
    const lines = problemsOf(text).map(formatCatalogProblem);
    expect(lines).toHaveLength(6);
    for (const value of ['secret', 'secreta', 'secreto', '12345', 'XYZ', '77']) {
      expect(lines.join('\n')).not.toContain(value);
    }
  });
});
