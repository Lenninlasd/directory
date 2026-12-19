import { describe, expect, it } from 'vitest';
import type { Execute } from '../../src/db/database.ts';
import type { DraftItem } from '../../src/domain/catalogItem.ts';
import {
  findCatalogBusiness,
  findDraft,
  findPublicCatalog,
  findPublishedCatalog,
  openDraft,
  publishDraft,
  saveDraftItem,
  savePublishedPhoto,
} from '../../src/repositories/catalogRepository.ts';

// add-catalog-api design D-1, D-6, D-7, and D-12; add-product-photos design D-10, D-11, and D-23. Every product here
// is invented, and so is every photo name.

const PHOTO = 'c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg';

interface RecordedCall {
  sql: string;
  parameters: Record<string, string>;
}

/** An `Execute` that records each call and answers with the next list of records. */
function fakeExecute(...responses: Record<string, unknown>[][]): { execute: Execute; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const execute: Execute = async (sql, parameters = {}) => {
    calls.push({ sql, parameters });
    return responses[calls.length - 1] ?? [];
  };
  return { execute, calls };
}

/** The SQL with its whitespace collapsed, so a test can look for a clause on one line. */
function flat(sql: string | undefined): string {
  return (sql ?? '').replace(/\s+/g, ' ').trim();
}

const BUSINESS_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';
const IMPORT_ID = '7d2c9a10-3b4e-4f5a-8c6d-1e2f3a4b5c6d';

function item(overrides: Partial<DraftItem> = {}): DraftItem {
  return {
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
    ...overrides,
  };
}

const newDraft = {
  businessId: BUSINESS_ID,
  model: 'example-model',
  promptVersion: 'v1',
  sourceKind: 'pdf' as const,
  sourceSha256: 'a'.repeat(64),
  currency: 'COP' as const,
  products: [
    item(),
    item({ position: 1, category: 'Almuerzos', name: 'Sopa del día', priceText: 'Precio del día', price: null, priceNote: 'Precio del día' }),
    item({ position: 2, category: null, name: 'Café', variant: 'Grande', priceText: '2,5', price: 2.5, description: 'Con leche.', photo: PHOTO }),
  ],
};

describe('openDraft', () => {
  it('discards the open draft first, as its own statement (design D-1)', async () => {
    const { execute, calls } = fakeExecute([], [{ import_id: IMPORT_ID, product_count: 3 }]);

    await openDraft(execute, newDraft);

    expect(calls).toHaveLength(2);
    expect(flat(calls[0]?.sql)).toMatch(/^UPDATE catalog_imports SET status = 'discarded' WHERE/);
    expect(flat(calls[0]?.sql)).toContain("status = 'draft'");
    expect(calls[0]?.parameters).toEqual({ businessId: BUSINESS_ID });
  });

  it('then inserts the import record and its products in one WITH statement', async () => {
    const { execute, calls } = fakeExecute([], [{ import_id: IMPORT_ID, product_count: 3 }]);

    await openDraft(execute, newDraft);

    const sql = flat(calls[1]?.sql);
    expect(sql).toMatch(/^WITH new_import AS \( INSERT INTO catalog_imports/);
    expect(sql).toContain('INSERT INTO catalog_import_items');
    expect(sql).toContain('jsonb_to_recordset(CAST(:items AS jsonb))');
    expect(sql).toContain('FROM new_import');
    expect(sql).toContain("'draft'");
    // The new draft is written only for an active business.
    expect(sql).toContain('is_active = true');
  });

  it('sends every value as a named string parameter, the products as one JSON list', async () => {
    const { execute, calls } = fakeExecute([], [{ import_id: IMPORT_ID, product_count: 3 }]);

    await openDraft(execute, newDraft);

    const { items, ...parameters } = calls[1]?.parameters ?? {};
    expect(parameters).toEqual({
      businessId: BUSINESS_ID,
      model: 'example-model',
      promptVersion: 'v1',
      sourceKind: 'pdf',
      sourceSha256: 'a'.repeat(64),
      currency: 'COP',
    });
    expect(JSON.parse(items ?? '')).toEqual([
      { position: 0, category: 'Bebidas', name: 'Limonada', variant: null, price_text: '8.000', price: 8000, price_note: null, description: null, photo: null },
      {
        position: 1,
        category: 'Almuerzos',
        name: 'Sopa del día',
        variant: null,
        price_text: 'Precio del día',
        price: null,
        price_note: 'Precio del día',
        description: null,
        photo: null,
      },
      {
        position: 2,
        category: null,
        name: 'Café',
        variant: 'Grande',
        price_text: '2,5',
        price: 2.5,
        price_note: null,
        description: 'Con leche.',
        photo: PHOTO,
      },
    ]);
  });

  it('names every column of the JSON products in the AS clause, with each product carrying its position', async () => {
    const { execute, calls } = fakeExecute([], [{ import_id: IMPORT_ID, product_count: 3 }]);

    await openDraft(execute, newDraft);

    expect(flat(calls[1]?.sql)).toContain(
      'AS item(position integer, category text, name text, variant text, price_text text, price numeric, price_note text, description text, photo text)',
    );
  });

  it('inserts the photo of each product with the others, a product of the file having none (add-product-photos design D-10)', async () => {
    const { execute, calls } = fakeExecute([], [{ import_id: IMPORT_ID, product_count: 3 }]);

    await openDraft(execute, newDraft);

    const sql = flat(calls[1]?.sql);
    expect(sql).toContain(
      'INSERT INTO catalog_import_items (import_id, position, category, name, variant, price_text, price, price_note, description, photo)',
    );
    expect(sql).toContain('item.price_note, item.description, item.photo');
  });

  it('returns the new import and how many products it holds', async () => {
    const { execute } = fakeExecute([], [{ import_id: IMPORT_ID, product_count: 3 }]);

    await expect(openDraft(execute, newDraft)).resolves.toEqual({ importId: IMPORT_ID, productCount: 3 });
  });

  it('returns null when no active business has that id, so the caller rolls back', async () => {
    const { execute } = fakeExecute([], []);

    await expect(openDraft(execute, newDraft)).resolves.toBeNull();
  });
});

describe('findCatalogBusiness', () => {
  it('reads the active business with its open draft, as one statement', async () => {
    const { execute, calls } = fakeExecute([]);

    await findCatalogBusiness(execute, BUSINESS_ID);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain('FROM businesses');
    expect(sql).toContain("LEFT JOIN catalog_imports AS draft ON draft.business_id = business.id AND draft.status = 'draft'");
    expect(sql).toContain('WHERE business.id = CAST(:businessId AS uuid) AND business.is_active = true');
    expect(calls[0]?.parameters).toEqual({ businessId: BUSINESS_ID });
  });

  it('returns null when no active business has that id', async () => {
    const { execute } = fakeExecute([]);

    await expect(findCatalogBusiness(execute, BUSINESS_ID)).resolves.toBeNull();
  });

  it('returns the business with no draft', async () => {
    const { execute } = fakeExecute([
      { name: 'Panadería Ejemplo', import_id: null, revision: null, currency: null, imported_at: null, product_count: 0 },
    ]);

    await expect(findCatalogBusiness(execute, BUSINESS_ID)).resolves.toEqual({ name: 'Panadería Ejemplo', draft: null });
  });

  it('returns the draft with its revision and number of products', async () => {
    const { execute } = fakeExecute([
      {
        name: 'Panadería Ejemplo',
        import_id: IMPORT_ID,
        revision: 4,
        currency: 'COP',
        imported_at: '2026-12-01T15:04:05.000Z',
        product_count: 42,
      },
    ]);

    await expect(findCatalogBusiness(execute, BUSINESS_ID)).resolves.toEqual({
      name: 'Panadería Ejemplo',
      draft: { importId: IMPORT_ID, revision: 4, currency: 'COP', importedAt: '2026-12-01T15:04:05.000Z', productCount: 42 },
    });
  });

  it('throws on a record with an unexpected value, naming the column only', async () => {
    const { execute } = fakeExecute([
      { name: 'Panadería Ejemplo', import_id: IMPORT_ID, revision: '4', currency: 'COP', imported_at: '2026-12-01T15:04:05.000Z', product_count: 1 },
    ]);

    await expect(findCatalogBusiness(execute, BUSINESS_ID)).rejects.toThrow('revision');
  });
});

describe('findDraft', () => {
  const header = { import_id: IMPORT_ID, revision: 2, currency: 'COP', imported_at: '2026-12-01T15:04:05.000Z' };
  const limonadaRecord = {
    ...header,
    position: 0,
    category: 'Bebidas',
    name: 'Limonada',
    variant: null,
    price_text: '8.000',
    price: '8000.00',
    price_note: null,
    description: null,
    photo: PHOTO,
    excluded: false,
    edited: false,
  };
  const sopaRecord = {
    ...header,
    position: 1,
    category: 'Almuerzos',
    name: 'Sopa del día',
    variant: null,
    price_text: 'Precio del día',
    price: null,
    price_note: 'Precio del día',
    description: null,
    photo: null,
    excluded: true,
    edited: true,
  };

  it('reads the open draft of an active business and its products in one statement, ordered by position', async () => {
    const { execute, calls } = fakeExecute([]);

    await findDraft(execute, BUSINESS_ID);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain("draft.status = 'draft'");
    expect(sql).toContain('business.is_active = true');
    expect(sql).toContain('LEFT JOIN catalog_import_items AS item ON item.import_id = draft.id');
    expect(sql).toContain('item.price::text AS price');
    expect(sql).toContain('item.photo AS photo');
    expect(sql).toMatch(/ORDER BY item\.position$/);
    expect(calls[0]?.parameters).toEqual({ businessId: BUSINESS_ID });
  });

  it('returns null when there is no open draft', async () => {
    const { execute } = fakeExecute([]);

    await expect(findDraft(execute, BUSINESS_ID)).resolves.toBeNull();
  });

  it('turns records into products, keeping the price as the database text and as a number (design D-12)', async () => {
    const { execute } = fakeExecute([limonadaRecord, sopaRecord]);

    await expect(findDraft(execute, BUSINESS_ID)).resolves.toEqual({
      importId: IMPORT_ID,
      revision: 2,
      currency: 'COP',
      importedAt: '2026-12-01T15:04:05.000Z',
      items: [
        { ...item(), photo: PHOTO, databasePrice: '8000.00' },
        {
          ...item({ position: 1, category: 'Almuerzos', name: 'Sopa del día', priceText: 'Precio del día', price: null }),
          priceNote: 'Precio del día',
          photo: null,
          excluded: true,
          edited: true,
          databasePrice: null,
        },
      ],
    });
  });

  it('reads euro prices with their cents', async () => {
    const { execute } = fakeExecute([{ ...limonadaRecord, currency: 'EUR', price_text: '9,50 €', price: '9.50' }]);

    const draft = await findDraft(execute, BUSINESS_ID);

    expect(draft?.items[0]).toMatchObject({ price: 9.5, databasePrice: '9.50' });
  });

  it('returns a draft with no products when the only record has none', async () => {
    const empty = Object.fromEntries(Object.keys(limonadaRecord).map((key) => [key, key in header ? limonadaRecord[key as keyof typeof limonadaRecord] : null]));
    const { execute } = fakeExecute([empty]);

    await expect(findDraft(execute, BUSINESS_ID)).resolves.toMatchObject({ revision: 2, items: [] });
  });

  it.each([
    ['price', '8000'],
    ['price', 8000],
    ['currency', 'USD'],
    ['excluded', 'false'],
    ['position', 1.5],
    ['name', null],
    ['photo', 'napoleon.jpg'],
    ['photo', PHOTO.toUpperCase()],
    ['photo', 12],
  ])('throws on an unexpected %s, naming the column only', async (column, value) => {
    const { execute } = fakeExecute([{ ...limonadaRecord, [column]: value }]);

    const error = await findDraft(execute, BUSINESS_ID).catch((caught: unknown) => caught as Error);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain(column);
    expect((error as Error).message).not.toContain('Limonada');
  });
});

describe('saveDraftItem', () => {
  const fields = {
    category: 'Bebidas',
    name: 'Limonada',
    variant: null,
    price: 9000,
    priceNote: null,
    description: null,
    excluded: true,
  };

  it('saves one product and adds 1 to the revision, in one statement (design D-6)', async () => {
    const { execute, calls } = fakeExecute([{ position: 3 }]);

    await saveDraftItem(execute, BUSINESS_ID, 3, fields);

    expect(calls).toHaveLength(1);
    const sql = flat(calls[0]?.sql);
    expect(sql).toMatch(/^WITH input AS \(/);
    expect(sql).toContain('UPDATE catalog_imports AS draft SET revision = draft.revision + 1');
    expect(sql).toContain("draft.status = 'draft'");
    expect(sql).toContain('business.is_active = true');
    expect(sql).toContain('UPDATE catalog_import_items AS item SET');
  });

  it("updates the product only through the RETURNING of the import's update", async () => {
    const { execute, calls } = fakeExecute([{ position: 3 }]);

    await saveDraftItem(execute, BUSINESS_ID, 3, fields);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain('RETURNING draft.id');
    expect(sql).toContain('FROM bumped, input WHERE item.import_id = bumped.id');
  });

  it('keeps the price text and marks the product as saved by the admin', async () => {
    const { execute, calls } = fakeExecute([{ position: 3 }]);

    await saveDraftItem(execute, BUSINESS_ID, 3, fields);

    const sql = flat(calls[0]?.sql);
    expect(sql).not.toMatch(/price_text\s*=/);
    expect(sql).toContain('edited = true');
  });

  it('keeps the photo: the statement never names it (business-catalog spec, "The photo is kept")', async () => {
    const { execute, calls } = fakeExecute([{ position: 3 }]);

    await saveDraftItem(execute, BUSINESS_ID, 3, fields);

    expect(calls[0]?.sql).not.toMatch(/\bphoto\b/);
  });

  it('sends the ids from the caller and the product as one JSON parameter', async () => {
    const { execute, calls } = fakeExecute([{ position: 3 }]);

    await saveDraftItem(execute, BUSINESS_ID, 3, fields);

    const { item: itemJson, ...parameters } = calls[0]?.parameters ?? {};
    expect(parameters).toEqual({ businessId: BUSINESS_ID, position: '3' });
    expect(JSON.parse(itemJson ?? '')).toEqual(fields);
    expect(flat(calls[0]?.sql)).toContain('CAST(:position AS integer)');
  });

  it('tells that a product was saved', async () => {
    const { execute } = fakeExecute([{ position: 3 }]);

    await expect(saveDraftItem(execute, BUSINESS_ID, 3, fields)).resolves.toBe(true);
  });

  it('tells that nothing was saved, so the service can answer no_draft', async () => {
    const { execute } = fakeExecute([]);

    await expect(saveDraftItem(execute, BUSINESS_ID, 3, fields)).resolves.toBe(false);
  });
});

describe('publishDraft', () => {
  const publication = { businessId: BUSINESS_ID, revision: 4, contentSha256: 'b'.repeat(64) };

  it('is a single WITH statement matching the draft on business, status, and revision (design D-7)', async () => {
    const { execute, calls } = fakeExecute([{ product_count: 3 }]);

    await publishDraft(execute, publication);

    expect(calls).toHaveLength(1);
    const sql = flat(calls[0]?.sql);
    expect(sql).toMatch(/^WITH published AS \( UPDATE catalog_imports AS draft SET/);
    expect(sql).toContain("status = 'published'");
    expect(sql).toContain('content_sha256 = :contentSha256');
    expect(sql).toContain('draft.business_id = CAST(:businessId AS uuid)');
    expect(sql).toContain("draft.status = 'draft'");
    expect(sql).toContain('draft.revision = CAST(:revision AS integer)');
    expect(sql).toContain('business.is_active = true');
  });

  it('sends the ids, the revision, and the fingerprint as named string parameters', async () => {
    const { execute, calls } = fakeExecute([{ product_count: 3 }]);

    await publishDraft(execute, publication);

    expect(calls[0]?.parameters).toEqual({ businessId: BUSINESS_ID, revision: '4', contentSha256: 'b'.repeat(64) });
  });

  it("deletes and inserts only through the RETURNING of the import's update, so a stale revision touches no product", async () => {
    const { execute, calls } = fakeExecute([{ product_count: 3 }]);

    await publishDraft(execute, publication);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain('DELETE FROM products USING published WHERE products.business_id = published.business_id');
    expect(sql).toContain('FROM published JOIN catalog_import_items AS item ON item.import_id = published.id WHERE item.excluded = false');
    // Exactly one statement writes products from staging, and one deletes them.
    expect(sql.match(/INSERT INTO products/g)).toHaveLength(1);
    expect(sql.match(/DELETE FROM products/g)).toHaveLength(1);
  });

  it('copies the positions and photos of the staging rows and the currency of the import', async () => {
    const { execute, calls } = fakeExecute([{ product_count: 3 }]);

    await publishDraft(execute, publication);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain(
      'INSERT INTO products (business_id, import_id, position, category, name, variant, price, price_note, currency, description, photo)',
    );
    expect(sql).toContain(
      'SELECT published.business_id, published.id, item.position, item.category, item.name, item.variant, item.price, item.price_note, published.currency, item.description, item.photo',
    );
  });

  it('returns how many products were published', async () => {
    const { execute } = fakeExecute([{ product_count: 3 }]);

    await expect(publishDraft(execute, publication)).resolves.toEqual({ productCount: 3 });
  });

  it('returns null when no draft matched, which the service answers as draft_changed', async () => {
    const { execute } = fakeExecute([]);

    await expect(publishDraft(execute, publication)).resolves.toBeNull();
  });
});

describe('findPublicCatalog', () => {
  const limonada = {
    id: '4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10',
    category: 'Bebidas',
    name: 'Limonada',
    variant: null,
    price: '8000.00',
    price_note: null,
    currency: 'COP',
    description: null,
    photo: PHOTO,
  };
  const sopa = {
    id: '9a3d5e21-7c4b-4f0e-8b6a-2d1c0f9e8a77',
    category: 'Almuerzos',
    name: 'Sopa del día',
    variant: null,
    price: null,
    price_note: 'Precio del día',
    currency: 'COP',
    description: null,
    photo: null,
  };
  const noProduct = {
    id: null,
    category: null,
    name: null,
    variant: null,
    price: null,
    price_note: null,
    currency: null,
    description: null,
    photo: null,
  };

  it('reads the published products of an active business in one statement, ordered by position', async () => {
    const { execute, calls } = fakeExecute([]);

    await findPublicCatalog(execute, BUSINESS_ID);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain('FROM businesses AS business LEFT JOIN products AS product ON product.business_id = business.id');
    expect(sql).toContain('WHERE business.id = CAST(:businessId AS uuid) AND business.is_active = true');
    expect(sql).toMatch(/ORDER BY product\.position$/);
    expect(calls[0]?.parameters).toEqual({ businessId: BUSINESS_ID });
  });

  it('selects exactly the columns of a public product, the price note and the photo included', async () => {
    const { execute, calls } = fakeExecute([]);

    await findPublicCatalog(execute, BUSINESS_ID);

    const aliases = [...flat(calls[0]?.sql).matchAll(/\bAS\s+(\w+)\b(?!\s+ON)/gi)]
      .map((match) => match[1])
      .filter((alias) => alias !== 'uuid' && alias !== 'business' && alias !== 'product');
    expect(aliases.sort()).toEqual(['category', 'currency', 'description', 'id', 'name', 'photo', 'price', 'price_note', 'variant']);
  });

  it('never touches the products under review or a private column of businesses', async () => {
    const { execute, calls } = fakeExecute([]);

    await findPublicCatalog(execute, BUSINESS_ID);

    const sql = calls[0]?.sql ?? '';
    expect(sql).not.toContain('catalog_import_items');
    for (const column of [
      'google_place_id',
      'latitude',
      'longitude',
      'coordinates_source',
      'source_type',
      'source_category',
      'activity_score',
      'activity_as_of',
      'last_verified_at',
      'consented_at',
      'consent_channel',
      'admin_notes',
      'imported_opening_hours',
    ]) {
      expect(sql).not.toContain(column);
    }
  });

  it('returns null when no active business has that id', async () => {
    const { execute } = fakeExecute([]);

    await expect(findPublicCatalog(execute, BUSINESS_ID)).resolves.toBeNull();
  });

  it('returns an empty catalog for an active business that never published one', async () => {
    const { execute } = fakeExecute([noProduct]);

    await expect(findPublicCatalog(execute, BUSINESS_ID)).resolves.toEqual({ currency: null, products: [] });
  });

  it('returns the products with their prices as numbers, and the currency', async () => {
    const { execute } = fakeExecute([limonada, sopa]);

    await expect(findPublicCatalog(execute, BUSINESS_ID)).resolves.toEqual({
      currency: 'COP',
      products: [
        { id: limonada.id, category: 'Bebidas', name: 'Limonada', variant: null, price: 8000, priceNote: null, description: null, photo: PHOTO },
        {
          id: sopa.id,
          category: 'Almuerzos',
          name: 'Sopa del día',
          variant: null,
          price: null,
          priceNote: 'Precio del día',
          description: null,
          photo: null,
        },
      ],
    });
  });

  it('reads euro prices with their cents', async () => {
    const { execute } = fakeExecute([{ ...limonada, currency: 'EUR', price: '9.50' }]);

    await expect(findPublicCatalog(execute, BUSINESS_ID)).resolves.toMatchObject({ currency: 'EUR', products: [{ price: 9.5 }] });
  });

  it('throws on a record with an unexpected value, naming the column only', async () => {
    const { execute } = fakeExecute([{ ...limonada, price: 8000 }]);

    await expect(findPublicCatalog(execute, BUSINESS_ID)).rejects.toThrow('price');
  });

  it('throws on a photo that is not a stored name, naming the column only', async () => {
    const { execute } = fakeExecute([{ ...limonada, photo: 'napoleon.jpg' }]);

    const error = await findPublicCatalog(execute, BUSINESS_ID).catch((caught: unknown) => caught as Error);

    expect((error as Error).message).toContain('photo');
    expect((error as Error).message).not.toContain('napoleon');
  });

  it('throws when the products of one catalog have different currencies', async () => {
    const { execute } = fakeExecute([limonada, { ...sopa, currency: 'EUR' }]);

    await expect(findPublicCatalog(execute, BUSINESS_ID)).rejects.toThrow('currency');
  });
});

// add-product-photos design D-23: what the photo route reads before it computes the new fingerprint.
describe('findPublishedCatalog', () => {
  const PRODUCT_ID = '4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10';
  const OTHER_PRODUCT_ID = '9a3d5e21-7c4b-4f0e-8b6a-2d1c0f9e8a77';
  const FINGERPRINT = 'd'.repeat(64);
  const napoleon = {
    import_id: IMPORT_ID,
    content_sha256: FINGERPRINT,
    promoted: false,
    id: PRODUCT_ID,
    position: 0,
    category: 'Postres',
    name: 'Napoleón',
    variant: 'Pequeño',
    price: '4500.00',
    price_note: null,
    currency: 'COP',
    description: null,
    photo: null,
  };
  const sopa = {
    ...napoleon,
    id: OTHER_PRODUCT_ID,
    position: 2,
    category: 'Almuerzos',
    name: 'Sopa del día',
    variant: null,
    price: null,
    price_note: 'Precio del día',
    description: 'Cambia cada día.',
    photo: PHOTO,
  };
  const noProduct = Object.fromEntries(Object.keys(napoleon).map((column) => [column, null]));

  it('reads in one statement the published products of an active business, their import, and its fingerprint, by position', async () => {
    const { execute, calls } = fakeExecute([]);

    await findPublishedCatalog(execute, BUSINESS_ID);

    expect(calls).toHaveLength(1);
    const sql = flat(calls[0]?.sql);
    expect(sql).toContain('FROM businesses AS business LEFT JOIN products AS product ON product.business_id = business.id');
    expect(sql).toContain('LEFT JOIN catalog_imports AS published ON published.id = product.import_id');
    expect(sql).toContain('published.content_sha256 AS content_sha256');
    expect(sql).toContain('published.promoted_from IS NOT NULL AS promoted');
    expect(sql).toContain('WHERE business.id = CAST(:businessId AS uuid) AND business.is_active = true');
    expect(sql).toMatch(/ORDER BY product\.position$/);
    expect(calls[0]?.parameters).toEqual({ businessId: BUSINESS_ID });
  });

  it("reads the price as the database's text, which the fingerprint takes as is (design D-12)", async () => {
    const { execute, calls } = fakeExecute([]);

    await findPublishedCatalog(execute, BUSINESS_ID);

    expect(flat(calls[0]?.sql)).toContain('product.price::text AS price');
  });

  it('returns null when no active business has that id', async () => {
    const { execute } = fakeExecute([]);

    await expect(findPublishedCatalog(execute, BUSINESS_ID)).resolves.toBeNull();
  });

  it('returns no catalog for an active business that never published one', async () => {
    const { execute } = fakeExecute([noProduct]);

    await expect(findPublishedCatalog(execute, BUSINESS_ID)).resolves.toEqual({ published: null });
  });

  it('returns the import, its fingerprint, whether it was promoted, and each product with its id and photo', async () => {
    const { execute } = fakeExecute([napoleon, sopa]);

    await expect(findPublishedCatalog(execute, BUSINESS_ID)).resolves.toEqual({
      published: {
        importId: IMPORT_ID,
        contentSha256: FINGERPRINT,
        promoted: false,
        products: [
          {
            id: PRODUCT_ID,
            position: 0,
            category: 'Postres',
            name: 'Napoleón',
            variant: 'Pequeño',
            price: '4500.00',
            priceNote: null,
            currency: 'COP',
            description: null,
            photo: null,
          },
          {
            id: OTHER_PRODUCT_ID,
            position: 2,
            category: 'Almuerzos',
            name: 'Sopa del día',
            variant: null,
            price: null,
            priceNote: 'Precio del día',
            currency: 'COP',
            description: 'Cambia cada día.',
            photo: PHOTO,
          },
        ],
      },
    });
  });

  it('tells a promoted catalog (design D-24)', async () => {
    const { execute } = fakeExecute([{ ...napoleon, promoted: true }]);

    await expect(findPublishedCatalog(execute, BUSINESS_ID)).resolves.toMatchObject({ published: { promoted: true } });
  });

  it.each([
    ['products of two imports', [napoleon, { ...sopa, import_id: 'another-import' }], 'import_id'],
    ['a malformed photo', [{ ...napoleon, photo: 'napoleon.jpg' }], 'photo'],
    ['a price that is not a number', [{ ...napoleon, price: 'abc' }], 'price'],
  ])('refuses %s, naming the column and never the value', async (_case, records, column) => {
    const { execute } = fakeExecute(records);

    const error = await findPublishedCatalog(execute, BUSINESS_ID).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain(column);
    expect((error as Error).message).not.toContain('napoleon');
    expect((error as Error).message).not.toContain('another-import');
  });
});

// add-product-photos design D-23: the photo, the fingerprint, and the open draft change in one statement.
describe('savePublishedPhoto', () => {
  const update = {
    businessId: BUSINESS_ID,
    importId: IMPORT_ID,
    previousContentSha256: 'd'.repeat(64),
    contentSha256: 'e'.repeat(64),
    productIds: ['4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10', '9a3d5e21-7c4b-4f0e-8b6a-2d1c0f9e8a77'],
    photo: PHOTO,
  };

  it('stores the new fingerprint only on that import, at the fingerprint the service read, of an active business', async () => {
    const { execute, calls } = fakeExecute([{ product_count: 2 }]);

    await savePublishedPhoto(execute, update);

    expect(calls).toHaveLength(1);
    const sql = flat(calls[0]?.sql);
    expect(sql).toMatch(/^WITH input AS \(/);
    expect(sql).toContain('UPDATE catalog_imports AS published SET content_sha256 = :contentSha256');
    expect(sql).toContain('published.id = CAST(:importId AS uuid)');
    expect(sql).toContain('published.business_id = CAST(:businessId AS uuid)');
    expect(sql).toContain('published.content_sha256 = :previousContentSha256');
    expect(sql).toContain('business.is_active = true');
  });

  it('writes only while every id is still a product of that import and business', async () => {
    const { execute, calls } = fakeExecute([{ product_count: 2 }]);

    await savePublishedPhoto(execute, update);

    expect(flat(calls[0]?.sql)).toContain(
      'SELECT count(*) FROM products AS product WHERE product.import_id = published.id AND product.business_id = published.business_id AND product.id = ANY (input.ids) ) = cardinality(input.ids)',
    );
  });

  it("names the products by id and business, through the RETURNING of the import's update", async () => {
    const { execute, calls } = fakeExecute([{ product_count: 2 }]);

    await savePublishedPhoto(execute, update);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain('UPDATE products AS product SET photo = input.photo FROM fingerprinted, input');
    expect(sql).toContain(
      'WHERE product.business_id = fingerprinted.business_id AND product.import_id = fingerprinted.id AND product.id = ANY (input.ids)',
    );
    expect(sql.match(/UPDATE products/g)).toHaveLength(1);
  });

  it('gives the photo to the open draft by category and name, and adds 1 to its revision (scenario "An open draft")', async () => {
    const { execute, calls } = fakeExecute([{ product_count: 2 }]);

    await savePublishedPhoto(execute, update);

    const sql = flat(calls[0]?.sql);
    expect(sql).toContain('UPDATE catalog_import_items AS item SET photo = input.photo');
    expect(sql).toContain("draft.business_id = fingerprinted.business_id AND draft.status = 'draft' AND item.import_id = draft.id");
    expect(sql).toContain('changed.category IS NOT DISTINCT FROM item.category AND changed.name = item.name');
    expect(sql).toContain('UPDATE catalog_imports AS draft SET revision = draft.revision + 1');
    expect(sql).toContain('WHERE draft.id IN (SELECT import_id FROM draft_items)');
  });

  it('sends the ids and fingerprints from the caller, and the products and photo as one JSON parameter', async () => {
    const { execute, calls } = fakeExecute([{ product_count: 2 }]);

    await savePublishedPhoto(execute, update);

    const { change, ...parameters } = calls[0]?.parameters ?? {};
    expect(parameters).toEqual({
      businessId: BUSINESS_ID,
      importId: IMPORT_ID,
      previousContentSha256: 'd'.repeat(64),
      contentSha256: 'e'.repeat(64),
    });
    expect(JSON.parse(change ?? '')).toEqual({ productIds: update.productIds, photo: PHOTO });
  });

  it('sends a removed photo as null', async () => {
    const { execute, calls } = fakeExecute([{ product_count: 2 }]);

    await savePublishedPhoto(execute, { ...update, photo: null });

    expect(JSON.parse(calls[0]?.parameters.change ?? '')).toEqual({ productIds: update.productIds, photo: null });
  });

  it('tells that the photo was saved', async () => {
    const { execute } = fakeExecute([{ product_count: 2 }]);

    await expect(savePublishedPhoto(execute, update)).resolves.toBe(true);
  });

  it('tells that nothing was saved, so the service reads the catalog again', async () => {
    const { execute } = fakeExecute([]);

    await expect(savePublishedPhoto(execute, update)).resolves.toBe(false);
  });
});
