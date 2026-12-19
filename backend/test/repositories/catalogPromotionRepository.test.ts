import { describe, expect, it } from 'vitest';
import type { Execute } from '../../src/db/database.ts';
import {
  findImportProducts,
  findPlaceCatalog,
  insertPromotedImport,
  replaceProducts,
} from '../../src/repositories/catalogPromotionRepository.ts';

// business-catalog spec, "Catalog promotion"; add-catalog-api design D-9 and D-10; add-product-photos design D-12
// and D-13. Invented products and photo names only.

const PHOTO = 'c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg';

interface RecordedCall {
  sql: string;
  parameters: Record<string, string>;
}

function fakeExecute(...responses: Record<string, unknown>[][]): { execute: Execute; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const execute: Execute = async (sql, parameters = {}) => {
    calls.push({ sql, parameters });
    return responses[calls.length - 1] ?? [];
  };
  return { execute, calls };
}

function flat(sql: string | undefined): string {
  return (sql ?? '').replace(/\s+/g, ' ').trim();
}

const PLACE_ID = 'EXAMPLE_PLACE_ID_1';
const BUSINESS_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';
const IMPORT_ID = '7d2c9a10-3b4e-4f5a-8c6d-1e2f3a4b5c6d';
const DEV_IMPORT_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

const header = {
  business_id: BUSINESS_ID,
  name: 'Panadería Ejemplo',
  import_id: IMPORT_ID,
  source_kind: 'pdf',
  source_sha256: 'a'.repeat(64),
  model: 'example-model',
  prompt_version: 'v1',
  currency: 'COP',
  content_sha256: 'c'.repeat(64),
};

const productRecord = {
  position: 0,
  category: 'Panes',
  name: 'Pan de bono',
  variant: null,
  price: '2500.00',
  price_note: null,
  currency: 'COP',
  description: null,
  photo: null,
};

describe('findPlaceCatalog', () => {
  it('finds the active business by its place id, with its latest published import, in one statement (design D-10)', async () => {
    const { execute, calls } = fakeExecute([]);

    await findPlaceCatalog(execute, PLACE_ID);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain('WHERE business.google_place_id = :googlePlaceId AND business.is_active = true');
    expect(sql).toContain("latest.status = 'published'");
    expect(sql).toContain('ORDER BY latest.published_at DESC NULLS LAST, latest.imported_at DESC LIMIT 1');
    expect(calls[0]?.parameters).toEqual({ googlePlaceId: PLACE_ID });
  });

  it('returns null when no active business has that place id', async () => {
    const { execute } = fakeExecute([]);

    await expect(findPlaceCatalog(execute, PLACE_ID)).resolves.toBeNull();
  });

  it('returns the business with no published import', async () => {
    const empty = { ...header, import_id: null, source_kind: null, source_sha256: null, model: null, prompt_version: null, currency: null, content_sha256: null };
    const { execute } = fakeExecute([empty]);

    await expect(findPlaceCatalog(execute, PLACE_ID)).resolves.toEqual({
      businessId: BUSINESS_ID,
      name: 'Panadería Ejemplo',
      latestImport: null,
    });
  });

  it('returns the values of the latest published import', async () => {
    const { execute } = fakeExecute([header]);

    await expect(findPlaceCatalog(execute, PLACE_ID)).resolves.toEqual({
      businessId: BUSINESS_ID,
      name: 'Panadería Ejemplo',
      latestImport: {
        importId: IMPORT_ID,
        sourceKind: 'pdf',
        sourceSha256: 'a'.repeat(64),
        model: 'example-model',
        promptVersion: 'v1',
        currency: 'COP',
        contentSha256: 'c'.repeat(64),
      },
    });
  });

  it('throws on an unexpected value, naming the column only', async () => {
    const { execute } = fakeExecute([{ ...header, source_kind: 'docx' }]);

    await expect(findPlaceCatalog(execute, PLACE_ID)).rejects.toThrow('source_kind');
  });
});

describe('findImportProducts', () => {
  it('reads the published products of one import, ordered by position, with the price as the database text', async () => {
    const { execute, calls } = fakeExecute([productRecord]);

    const products = await findImportProducts(execute, IMPORT_ID);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain('FROM products WHERE import_id = CAST(:importId AS uuid)');
    expect(sql).toContain('price::text AS price');
    expect(sql).toMatch(/ORDER BY position$/);
    expect(calls[0]?.parameters).toEqual({ importId: IMPORT_ID });
    expect(products).toEqual([
      { position: 0, category: 'Panes', name: 'Pan de bono', variant: null, price: '2500.00', priceNote: null, currency: 'COP', description: null, photo: null },
    ]);
  });

  it('reads each product with its photo, which the fingerprint covers (add-product-photos design D-12)', async () => {
    const { execute, calls } = fakeExecute([{ ...productRecord, photo: PHOTO }]);

    const products = await findImportProducts(execute, IMPORT_ID);

    expect(flat(calls[0]?.sql)).toContain('photo AS photo');
    expect(products[0]?.photo).toBe(PHOTO);
  });

  it.each([
    ['price', 2500],
    ['price', '2500'],
    ['currency', 'USD'],
    ['position', -1],
    ['photo', 'pan.jpg'],
  ])('throws on an unexpected %s, naming the column only', async (column, value) => {
    const { execute } = fakeExecute([{ ...productRecord, [column]: value }]);

    const error = await findImportProducts(execute, IMPORT_ID).catch((caught: unknown) => caught as Error);

    expect((error as Error).message).toContain(column);
    expect((error as Error).message).not.toContain('Pan de bono');
  });
});

describe('insertPromotedImport', () => {
  const promoted = {
    businessId: BUSINESS_ID,
    sourceKind: 'pdf' as const,
    sourceSha256: 'a'.repeat(64),
    model: 'example-model',
    promptVersion: 'v1',
    currency: 'COP' as const,
    contentSha256: 'c'.repeat(64),
    promotedFrom: DEV_IMPORT_ID,
  };

  it('inserts a published import that copies the dev values and names the dev import', async () => {
    const { execute, calls } = fakeExecute([{ import_id: IMPORT_ID }]);

    await insertPromotedImport(execute, promoted);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain(
      'INSERT INTO catalog_imports (business_id, status, source_kind, source_sha256, model, prompt_version, currency, content_sha256, promoted_from, published_at)',
    );
    expect(sql).toContain("'published'");
    expect(sql).toContain('CAST(:promotedFrom AS uuid)');
    expect(sql).toContain('business.is_active = true');
    expect(calls[0]?.parameters).toEqual({
      businessId: BUSINESS_ID,
      sourceKind: 'pdf',
      sourceSha256: 'a'.repeat(64),
      model: 'example-model',
      promptVersion: 'v1',
      currency: 'COP',
      contentSha256: 'c'.repeat(64),
      promotedFrom: DEV_IMPORT_ID,
    });
  });

  it('returns the id of the new import, or null when the business is not active', async () => {
    await expect(insertPromotedImport(fakeExecute([{ import_id: IMPORT_ID }]).execute, promoted)).resolves.toBe(IMPORT_ID);
    await expect(insertPromotedImport(fakeExecute([]).execute, promoted)).resolves.toBeNull();
  });
});

describe('replaceProducts', () => {
  const products = [
    { position: 0, category: 'Panes', name: 'Pan de bono', variant: null, price: '2500.00', priceNote: null, currency: 'COP' as const, description: null, photo: PHOTO },
    { position: 2, category: 'Almuerzos', name: 'Sopa del día', variant: null, price: null, priceNote: 'Precio del día', currency: 'COP' as const, description: null },
  ];

  it('deletes the business products, then inserts the new ones in one statement, keeping their positions and photos', async () => {
    const { execute, calls } = fakeExecute([], [{ product_count: 2 }]);

    const count = await replaceProducts(execute, { businessId: BUSINESS_ID, importId: IMPORT_ID, products });

    expect(count).toBe(2);
    expect(calls).toHaveLength(2);
    expect(flat(calls[0]?.sql)).toBe('DELETE FROM products WHERE business_id = CAST(:businessId AS uuid)');
    expect(calls[0]?.parameters).toEqual({ businessId: BUSINESS_ID });
    const sql = flat(calls[1]?.sql);
    expect(sql).toContain('jsonb_to_recordset(CAST(:products AS jsonb))');
    expect(sql).toContain(
      'AS item(position integer, category text, name text, variant text, price numeric, price_note text, currency text, description text, photo text)',
    );
    expect(sql).toContain(
      'INSERT INTO products (business_id, import_id, position, category, name, variant, price, price_note, currency, description, photo)',
    );
    expect(sql).toContain('item.currency, item.description, item.photo');
    const { products: productsJson, ...parameters } = calls[1]?.parameters ?? {};
    expect(parameters).toEqual({ businessId: BUSINESS_ID, importId: IMPORT_ID });
    expect(JSON.parse(productsJson ?? '')).toEqual([
      { position: 0, category: 'Panes', name: 'Pan de bono', variant: null, price: '2500.00', price_note: null, currency: 'COP', description: null, photo: PHOTO },
      { position: 2, category: 'Almuerzos', name: 'Sopa del día', variant: null, price: null, price_note: 'Precio del día', currency: 'COP', description: null, photo: null },
    ]);
  });
});
