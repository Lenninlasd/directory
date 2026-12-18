import { describe, expect, it, vi } from 'vitest';
import { contentFingerprint } from '../../src/domain/catalogFingerprint.ts';
import type { CatalogBusiness, PublicCatalog, StoredDraft, StoredDraftItem } from '../../src/repositories/catalogRepository.ts';
import {
  publishCatalogDraft,
  readCatalogDraft,
  readPublicCatalog,
  saveCatalogDraftItem,
  type CatalogDependencies,
} from '../../src/services/catalogService.ts';

// business-catalog spec, "Public catalog", "Reading the draft", "Saving a draft product", and "Publishing a
// catalog"; add-catalog-api design D-3, D-6, D-7, and D-8; add-product-photos design D-10 to D-12. Every product and
// photo name here is invented.

const PHOTO = 'c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg';

const BUSINESS_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';
const IMPORT_ID = '7d2c9a10-3b4e-4f5a-8c6d-1e2f3a4b5c6d';

function storedItem(overrides: Partial<StoredDraftItem> = {}): StoredDraftItem {
  return {
    position: 0,
    category: 'Bebidas',
    name: 'Limonada',
    variant: null,
    priceText: '8.000',
    price: 8000,
    priceNote: null,
    description: null,
    photo: null,
    excluded: false,
    edited: false,
    databasePrice: '8000.00',
    ...overrides,
  };
}

const jugo = storedItem({ position: 1, name: 'Jugo natural', variant: 'Lulo', priceText: '12 mil', price: 12, databasePrice: '12.00' });

function storedDraft(items: StoredDraftItem[] = [storedItem(), jugo], revision = 0): StoredDraft {
  return { importId: IMPORT_ID, revision, currency: 'COP', importedAt: '2026-12-01T15:04:05.000Z', items };
}

function business(draft: StoredDraft | null): CatalogBusiness {
  return {
    name: 'Panadería Ejemplo',
    draft:
      draft === null
        ? null
        : {
            importId: draft.importId,
            revision: draft.revision,
            currency: draft.currency,
            importedAt: draft.importedAt,
            productCount: draft.items.length,
          },
  };
}

const publicCatalog: PublicCatalog = {
  currency: 'COP',
  products: [
    { id: '4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10', category: 'Bebidas', name: 'Limonada', variant: null, price: 8000, priceNote: null, description: null, photo: null },
  ],
};

/** Repository fakes around one stored draft; `draft: null` is an active business with no draft. */
function fakeDependencies(state: { draft?: StoredDraft | null; active?: boolean } = {}) {
  const draft = state.draft === undefined ? storedDraft() : state.draft;
  const active = state.active ?? true;
  const dependencies = {
    findPublicCatalog: vi.fn<CatalogDependencies['findPublicCatalog']>(async () => (active ? publicCatalog : null)),
    findCatalogBusiness: vi.fn<CatalogDependencies['findCatalogBusiness']>(async () => (active ? business(draft) : null)),
    findDraft: vi.fn<CatalogDependencies['findDraft']>(async () => (active ? draft : null)),
    saveDraftItem: vi.fn<CatalogDependencies['saveDraftItem']>(async () => active && draft !== null),
    publishDraft: vi.fn<CatalogDependencies['publishDraft']>(async () => ({ productCount: 2 })),
  };
  return dependencies;
}

function repositoryCalls(dependencies: ReturnType<typeof fakeDependencies>): number {
  return Object.values(dependencies).reduce((count, fake) => count + fake.mock.calls.length, 0);
}

const validFields = {
  category: 'Bebidas',
  name: 'Jugo natural',
  variant: 'Lulo',
  price: 12000,
  priceNote: null,
  description: null,
  excluded: false,
};

describe('readPublicCatalog', () => {
  it('answers not_found for a malformed id without reaching the repository', async () => {
    const dependencies = fakeDependencies();

    await expect(readPublicCatalog({ id: 'not-a-uuid' }, dependencies)).resolves.toEqual({ status: 'not_found' });
    await expect(readPublicCatalog({ id: `${BUSINESS_ID}'` }, dependencies)).resolves.toEqual({ status: 'not_found' });
    expect(repositoryCalls(dependencies)).toBe(0);
  });

  it('answers not_found for an id of no active business', async () => {
    await expect(readPublicCatalog({ id: BUSINESS_ID }, fakeDependencies({ active: false }))).resolves.toEqual({
      status: 'not_found',
    });
  });

  it('returns the published catalog', async () => {
    const dependencies = fakeDependencies();

    await expect(readPublicCatalog({ id: BUSINESS_ID }, dependencies)).resolves.toEqual({ status: 'found', catalog: publicCatalog });
    expect(dependencies.findPublicCatalog).toHaveBeenCalledWith(BUSINESS_ID);
  });
});

describe('readCatalogDraft', () => {
  it('answers not_found for a malformed id without reaching the repository', async () => {
    const dependencies = fakeDependencies();

    await expect(readCatalogDraft({ id: 'abc' }, dependencies)).resolves.toEqual({ status: 'not_found' });
    expect(repositoryCalls(dependencies)).toBe(0);
  });

  it('tells an unknown business from one with no open draft', async () => {
    await expect(readCatalogDraft({ id: BUSINESS_ID }, fakeDependencies({ active: false }))).resolves.toEqual({ status: 'not_found' });
    await expect(readCatalogDraft({ id: BUSINESS_ID }, fakeDependencies({ draft: null }))).resolves.toEqual({ status: 'no_draft' });
  });

  it('returns the draft with the doubts of each product and canPublish, without the database price', async () => {
    const outcome = await readCatalogDraft({ id: BUSINESS_ID }, fakeDependencies());

    expect(outcome).toEqual({
      status: 'found',
      draft: {
        currency: 'COP',
        importedAt: '2026-12-01T15:04:05.000Z',
        revision: 0,
        canPublish: false,
        items: [
          { position: 0, category: 'Bebidas', name: 'Limonada', variant: null, priceText: '8.000', price: 8000, priceNote: null, description: null, photo: null, excluded: false, edited: false, doubts: [] },
          { position: 1, category: 'Bebidas', name: 'Jugo natural', variant: 'Lulo', priceText: '12 mil', price: 12, priceNote: null, description: null, photo: null, excluded: false, edited: false, doubts: ['mismatch', 'unlikely'] },
        ],
      },
    });
  });

  it('returns the photo name of each product, or null (business-catalog spec, "Reading the draft")', async () => {
    const outcome = await readCatalogDraft({ id: BUSINESS_ID }, fakeDependencies({ draft: storedDraft([storedItem({ photo: PHOTO }), jugo]) }));

    expect(outcome.status === 'found' && outcome.draft.items.map((item) => item.photo)).toEqual([PHOTO, null]);
  });
});

describe('saveCatalogDraftItem', () => {
  const save = (dependencies: ReturnType<typeof fakeDependencies>, body: unknown, position = '1', id = BUSINESS_ID) =>
    saveCatalogDraftItem({ id, position, body }, dependencies);

  it('saves the checked fields at that position, then returns the draft read again', async () => {
    const dependencies = fakeDependencies();

    const outcome = await save(dependencies, { ...validFields, name: ' Jugo natural ' });

    expect(dependencies.saveDraftItem).toHaveBeenCalledExactlyOnceWith(BUSINESS_ID, 1, validFields);
    expect(dependencies.findDraft).toHaveBeenCalledAfter(dependencies.saveDraftItem);
    expect(outcome.status).toBe('saved');
  });

  it.each([
    ['not an object', 'Limonada'],
    ['a list', [validFields]],
    ['null', null],
    ['an eighth field', { ...validFields, priceText: '12 mil' }],
    ['no excluded', { ...validFields, excluded: undefined }],
    ['excluded that is not true or false', { ...validFields, excluded: 'false' }],
    ['a name that breaks its rule', { ...validFields, name: '' }],
    ['a price with three decimals', { ...validFields, price: 1.005 }],
    ['a price note of 121 characters', { ...validFields, price: null, priceNote: 'a'.repeat(121) }],
    ['a price and a price note', { ...validFields, priceNote: 'Consultar' }],
    ['a photo field', { ...validFields, photo: PHOTO }],
  ])('answers invalid_item for %s, and never reaches the repository', async (_case, body) => {
    const dependencies = fakeDependencies();
    const fields = typeof body === 'object' && body !== null && !Array.isArray(body) ? JSON.parse(JSON.stringify(body)) : body;

    await expect(save(dependencies, fields)).resolves.toEqual({ status: 'invalid_item' });
    expect(repositoryCalls(dependencies)).toBe(0);
  });

  it('keeps the photo: the saved fields have none, and the draft read again shows it (scenario "The photo is kept")', async () => {
    const dependencies = fakeDependencies({ draft: storedDraft([storedItem(), { ...jugo, photo: PHOTO }]) });

    const outcome = await save(dependencies, validFields);

    expect(dependencies.saveDraftItem.mock.calls[0]?.[2]).not.toHaveProperty('photo');
    expect(outcome.status === 'saved' && outcome.draft.items[1]?.photo).toBe(PHOTO);
  });

  it('checks the body before the business (scenario "Order of the checks when saving")', async () => {
    const dependencies = fakeDependencies({ active: false });

    await expect(save(dependencies, { ...validFields, name: '' }, 'abc', 'not-a-uuid')).resolves.toEqual({ status: 'invalid_item' });
    expect(repositoryCalls(dependencies)).toBe(0);
  });

  it('answers not_found for a malformed or unknown business', async () => {
    await expect(save(fakeDependencies(), validFields, '1', 'not-a-uuid')).resolves.toEqual({ status: 'not_found' });
    await expect(save(fakeDependencies({ active: false }), validFields)).resolves.toEqual({ status: 'not_found' });
  });

  it('checks the open draft before the position', async () => {
    const dependencies = fakeDependencies({ draft: null });

    await expect(save(dependencies, validFields, 'abc')).resolves.toEqual({ status: 'no_draft' });
    expect(dependencies.saveDraftItem).not.toHaveBeenCalled();
  });

  it.each(['-1', '1.5', 'abc', '', '01', '+1', '1e0', '2'])('answers not_found for the position %j of a draft of 2 products', async (position) => {
    const dependencies = fakeDependencies();

    await expect(save(dependencies, validFields, position)).resolves.toEqual({ status: 'not_found' });
    expect(dependencies.saveDraftItem).not.toHaveBeenCalled();
  });

  it('answers no_draft when the draft was published or replaced before the save (scenario "The draft closes while saving")', async () => {
    const dependencies = fakeDependencies();
    dependencies.saveDraftItem.mockResolvedValue(false);

    await expect(save(dependencies, validFields)).resolves.toEqual({ status: 'no_draft' });
  });
});

describe('publishCatalogDraft', () => {
  const publish = (dependencies: ReturnType<typeof fakeDependencies>, revision: unknown = 0, id = BUSINESS_ID) =>
    publishCatalogDraft({ id, revision }, dependencies);
  const publishable = (items: StoredDraftItem[], revision = 0) => fakeDependencies({ draft: storedDraft(items, revision) });
  const corrected = storedItem({ position: 1, name: 'Jugo natural', variant: 'Lulo', priceText: '12 mil', price: 12000, databasePrice: '12000.00', edited: true });

  it.each([undefined, null, '0', 1.5, Number.NaN, true])('answers invalid_request for the revision %j, and never reaches the repository', async (revision) => {
    const dependencies = fakeDependencies();

    // Called directly: the helper's default would turn `undefined` into 0.
    await expect(publishCatalogDraft({ id: BUSINESS_ID, revision }, dependencies)).resolves.toEqual({ status: 'invalid_request' });
    expect(repositoryCalls(dependencies)).toBe(0);
  });

  it('answers not_found for a malformed or unknown business, and no_draft with no open draft', async () => {
    await expect(publish(fakeDependencies(), 0, 'not-a-uuid')).resolves.toEqual({ status: 'not_found' });
    await expect(publish(fakeDependencies({ active: false }))).resolves.toEqual({ status: 'not_found' });
    await expect(publish(fakeDependencies({ draft: null }))).resolves.toEqual({ status: 'no_draft' });
  });

  it('answers draft_changed before the doubts, for a stale revision (scenario "Several problems at once")', async () => {
    const dependencies = fakeDependencies({ draft: storedDraft([storedItem(), jugo], 3) });

    await expect(publish(dependencies, 2)).resolves.toEqual({ status: 'draft_changed' });
    expect(dependencies.publishDraft).not.toHaveBeenCalled();
  });

  it('answers draft_changed before empty_draft, for a stale revision', async () => {
    const dependencies = publishable([storedItem({ excluded: true })], 3);

    await expect(publish(dependencies, 2)).resolves.toEqual({ status: 'draft_changed' });
  });

  it('answers empty_draft when every product is excluded', async () => {
    const dependencies = publishable([storedItem({ excluded: true }), { ...jugo, excluded: true }]);

    await expect(publish(dependencies)).resolves.toEqual({ status: 'empty_draft' });
    expect(dependencies.publishDraft).not.toHaveBeenCalled();
  });

  it('answers doubtful_prices with the positions of products that are not excluded', async () => {
    const dependencies = publishable([
      storedItem(),
      jugo,
      storedItem({ position: 2, priceText: null }),
      storedItem({ position: 3, price: 9000, databasePrice: '9000.00', excluded: true }),
    ]);

    await expect(publish(dependencies)).resolves.toEqual({ status: 'doubtful_prices', positions: [1, 2] });
    expect(dependencies.publishDraft).not.toHaveBeenCalled();
  });

  it('publishes a product with no price, since a missing price does not block', async () => {
    const sopa = storedItem({ position: 1, category: 'Almuerzos', name: 'Sopa del día', priceText: 'Precio del día', price: null, priceNote: 'Precio del día', databasePrice: null });

    await expect(publish(publishable([storedItem(), sopa]))).resolves.toMatchObject({ status: 'published' });
  });

  it('publishes at the revision it read, with the fingerprint of the products that are not excluded', async () => {
    const excluded = storedItem({ position: 2, name: 'Agua', priceText: null, price: 2000, databasePrice: '2000.00', excluded: true });
    const dependencies = publishable([storedItem(), corrected, excluded], 4);

    const outcome = await publish(dependencies, 4);

    const expected = contentFingerprint([
      { position: 0, category: 'Bebidas', name: 'Limonada', variant: null, price: '8000.00', priceNote: null, currency: 'COP', description: null },
      { position: 1, category: 'Bebidas', name: 'Jugo natural', variant: 'Lulo', price: '12000.00', priceNote: null, currency: 'COP', description: null },
    ]);
    expect(dependencies.publishDraft).toHaveBeenCalledExactlyOnceWith({ businessId: BUSINESS_ID, revision: 4, contentSha256: expected });
    expect(outcome).toEqual({ status: 'published', catalog: publicCatalog });
  });

  it('covers the photos in the fingerprint it publishes with (add-product-photos design D-12)', async () => {
    const dependencies = publishable([storedItem({ photo: PHOTO }), corrected], 4);

    await publish(dependencies, 4);

    const expected = contentFingerprint([
      { position: 0, category: 'Bebidas', name: 'Limonada', variant: null, price: '8000.00', priceNote: null, currency: 'COP', description: null, photo: PHOTO },
      { position: 1, category: 'Bebidas', name: 'Jugo natural', variant: 'Lulo', price: '12000.00', priceNote: null, currency: 'COP', description: null },
    ]);
    expect(dependencies.publishDraft).toHaveBeenCalledExactlyOnceWith({ businessId: BUSINESS_ID, revision: 4, contentSha256: expected });
  });

  it('answers draft_changed when the draft changed between the read and the publish', async () => {
    const dependencies = publishable([storedItem()]);
    dependencies.publishDraft.mockResolvedValue(null);

    await expect(publish(dependencies)).resolves.toEqual({ status: 'draft_changed' });
    expect(dependencies.findPublicCatalog).not.toHaveBeenCalled();
  });
});
