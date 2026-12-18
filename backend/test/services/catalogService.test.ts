import { describe, expect, it, vi } from 'vitest';
import { contentFingerprint } from '../../src/domain/catalogFingerprint.ts';
import type {
  CatalogBusiness,
  PublicCatalog,
  PublishedCatalog,
  PublishedProduct,
  StoredDraft,
  StoredDraftItem,
} from '../../src/repositories/catalogRepository.ts';
import {
  publishCatalogDraft,
  readCatalogDraft,
  readPublicCatalog,
  saveCatalogDraftItem,
  updateProductPhoto,
  type CatalogDependencies,
} from '../../src/services/catalogService.ts';

// business-catalog spec, "Public catalog", "Reading the draft", "Saving a draft product", "Publishing a catalog",
// and "Product photo update"; add-catalog-api design D-3, D-6, D-7, and D-8; add-product-photos design D-10 to D-12,
// D-23, and D-24. Every product and photo name here is invented.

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

const PAN_ID = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const NAPOLEON_SMALL_ID = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a';
const NAPOLEON_LARGE_ID = '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b';
const OTHER_PHOTO = '0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0.webp';

function publishedProduct(overrides: Partial<PublishedProduct> & Pick<PublishedProduct, 'id' | 'position'>): PublishedProduct {
  return {
    category: 'Postres',
    name: 'Napoleón',
    variant: null,
    price: '4500.00',
    priceNote: null,
    currency: 'COP',
    description: null,
    photo: null,
    ...overrides,
  };
}

/** The fingerprint of these products without their ids, as the repository would compare it. */
function fingerprintOf(products: PublishedProduct[]): string {
  return contentFingerprint(products.map(({ id: _id, ...values }) => values));
}

/** A published catalog of three products: "Pan de bono", and the two sizes of "Napoleón" (spec, "Product photo update"). */
function publishedCatalog(photos: { pan?: string | null; small?: string | null; large?: string | null } = {}, promoted = false): PublishedCatalog {
  const products = [
    publishedProduct({ id: PAN_ID, position: 0, category: 'Panes', name: 'Pan de bono', price: '2500.00', photo: photos.pan ?? null }),
    publishedProduct({ id: NAPOLEON_SMALL_ID, position: 1, variant: 'Pequeño', photo: photos.small ?? null }),
    publishedProduct({ id: NAPOLEON_LARGE_ID, position: 2, variant: 'Grande', price: '9000.00', photo: photos.large ?? null }),
  ];
  return { importId: IMPORT_ID, contentSha256: fingerprintOf(products), promoted, products };
}

/** Repository fakes around one stored draft; `draft: null` is an active business with no draft. */
function fakeDependencies(state: { draft?: StoredDraft | null; active?: boolean; published?: PublishedCatalog | null } = {}) {
  const draft = state.draft === undefined ? storedDraft() : state.draft;
  const active = state.active ?? true;
  const published = state.published === undefined ? publishedCatalog() : state.published;
  const dependencies = {
    findPublicCatalog: vi.fn<CatalogDependencies['findPublicCatalog']>(async () => (active ? publicCatalog : null)),
    findCatalogBusiness: vi.fn<CatalogDependencies['findCatalogBusiness']>(async () => (active ? business(draft) : null)),
    findDraft: vi.fn<CatalogDependencies['findDraft']>(async () => (active ? draft : null)),
    saveDraftItem: vi.fn<CatalogDependencies['saveDraftItem']>(async () => active && draft !== null),
    publishDraft: vi.fn<CatalogDependencies['publishDraft']>(async () => ({ productCount: 2 })),
    findPublishedCatalog: vi.fn<CatalogDependencies['findPublishedCatalog']>(async () => (active ? { published } : null)),
    savePublishedPhoto: vi.fn<CatalogDependencies['savePublishedPhoto']>(async () => true),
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

describe('updateProductPhoto', () => {
  const napoleonIds = [NAPOLEON_SMALL_ID, NAPOLEON_LARGE_ID];
  const setPhoto = (dependencies: ReturnType<typeof fakeDependencies>, body: unknown, id = BUSINESS_ID) =>
    updateProductPhoto({ id, body }, dependencies);

  it('sets the photo with the new fingerprint, at the import and fingerprint it read, and returns the public catalog (scenario "Adding a photo to a published product")', async () => {
    const dependencies = fakeDependencies();

    const outcome = await setPhoto(dependencies, { productIds: napoleonIds, photo: PHOTO });

    const withPhoto = publishedCatalog({ small: PHOTO, large: PHOTO });
    expect(dependencies.savePublishedPhoto).toHaveBeenCalledExactlyOnceWith({
      businessId: BUSINESS_ID,
      importId: IMPORT_ID,
      previousContentSha256: publishedCatalog().contentSha256,
      contentSha256: withPhoto.contentSha256,
      productIds: napoleonIds,
      photo: PHOTO,
    });
    expect(outcome).toEqual({ status: 'updated', catalog: publicCatalog });
    expect(dependencies.findPublicCatalog).toHaveBeenCalledExactlyOnceWith(BUSINESS_ID);
  });

  it('covers the photo in the new fingerprint, so it is not the one before (scenario "The fingerprint follows")', async () => {
    const dependencies = fakeDependencies();

    await setPhoto(dependencies, { productIds: [NAPOLEON_SMALL_ID], photo: PHOTO });

    const [saved] = dependencies.savePublishedPhoto.mock.calls[0] ?? [];
    expect(saved?.contentSha256).toBe(
      contentFingerprint([
        { position: 0, category: 'Panes', name: 'Pan de bono', variant: null, price: '2500.00', priceNote: null, currency: 'COP', description: null },
        { position: 1, category: 'Postres', name: 'Napoleón', variant: 'Pequeño', price: '4500.00', priceNote: null, currency: 'COP', description: null, photo: PHOTO },
        { position: 2, category: 'Postres', name: 'Napoleón', variant: 'Grande', price: '9000.00', priceNote: null, currency: 'COP', description: null },
      ]),
    );
    expect(saved?.contentSha256).not.toBe(publishedCatalog().contentSha256);
  });

  it('removes a photo with null, and the fingerprint is the one without it', async () => {
    const dependencies = fakeDependencies({ published: publishedCatalog({ small: PHOTO, large: PHOTO }) });

    await setPhoto(dependencies, { productIds: napoleonIds, photo: null });

    expect(dependencies.savePublishedPhoto).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ photo: null, contentSha256: publishedCatalog().contentSha256 }),
    );
  });

  it('reads again when the stored fingerprint changed in between, and covers both photos (scenario "Two photos at the same time")', async () => {
    const dependencies = fakeDependencies();
    const changedMeanwhile = publishedCatalog({ pan: OTHER_PHOTO });
    dependencies.findPublishedCatalog
      .mockResolvedValueOnce({ published: publishedCatalog() })
      .mockResolvedValueOnce({ published: changedMeanwhile });
    dependencies.savePublishedPhoto.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    const outcome = await setPhoto(dependencies, { productIds: napoleonIds, photo: PHOTO });

    expect(outcome.status).toBe('updated');
    expect(dependencies.savePublishedPhoto).toHaveBeenCalledTimes(2);
    expect(dependencies.savePublishedPhoto).toHaveBeenLastCalledWith(
      expect.objectContaining({
        previousContentSha256: changedMeanwhile.contentSha256,
        contentSha256: publishedCatalog({ pan: OTHER_PHOTO, small: PHOTO, large: PHOTO }).contentSha256,
      }),
    );
  });

  it('fails after three attempts that saved nothing, so the route answers 500', async () => {
    const dependencies = fakeDependencies();
    dependencies.savePublishedPhoto.mockResolvedValue(false);

    await expect(setPhoto(dependencies, { productIds: napoleonIds, photo: PHOTO })).rejects.toThrow(Error);
    expect(dependencies.findPublishedCatalog).toHaveBeenCalledTimes(3);
    expect(dependencies.savePublishedPhoto).toHaveBeenCalledTimes(3);
    expect(dependencies.findPublicCatalog).not.toHaveBeenCalled();
  });

  it('answers catalog_changed when the catalog was published again between two attempts', async () => {
    const dependencies = fakeDependencies();
    const republished: PublishedCatalog = {
      ...publishedCatalog(),
      importId: 'another-import',
      products: [publishedProduct({ id: '4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d', position: 0 })],
    };
    dependencies.findPublishedCatalog
      .mockResolvedValueOnce({ published: publishedCatalog() })
      .mockResolvedValueOnce({ published: republished });
    dependencies.savePublishedPhoto.mockResolvedValueOnce(false);

    await expect(setPhoto(dependencies, { productIds: napoleonIds, photo: PHOTO })).resolves.toEqual({ status: 'catalog_changed' });
    expect(dependencies.savePublishedPhoto).toHaveBeenCalledOnce();
  });

  it('answers promoted_catalog and changes nothing for a catalog written by promote-catalog (scenario "A promoted catalog")', async () => {
    const dependencies = fakeDependencies({ published: publishedCatalog({}, true) });

    await expect(setPhoto(dependencies, { productIds: napoleonIds, photo: PHOTO })).resolves.toEqual({ status: 'promoted_catalog' });
    expect(dependencies.savePublishedPhoto).not.toHaveBeenCalled();
  });

  it.each([
    ['an id that is not a published product', publishedCatalog(), [NAPOLEON_SMALL_ID, '4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d']],
    ['a business that never published', null, [NAPOLEON_SMALL_ID]],
  ])('answers catalog_changed and changes nothing for %s (scenario "Products that are no longer published")', async (_case, published, productIds) => {
    const dependencies = fakeDependencies({ published });

    await expect(setPhoto(dependencies, { productIds, photo: PHOTO })).resolves.toEqual({ status: 'catalog_changed' });
    expect(dependencies.savePublishedPhoto).not.toHaveBeenCalled();
  });

  it('accepts ids written in capitals, and saves them as the database writes them', async () => {
    const dependencies = fakeDependencies();

    await setPhoto(dependencies, { productIds: napoleonIds.map((id) => id.toUpperCase()), photo: PHOTO });

    expect(dependencies.savePublishedPhoto).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ productIds: napoleonIds }));
  });

  it('accepts 50 ids', async () => {
    const fiftyIds = Array.from({ length: 50 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`);

    await expect(setPhoto(fakeDependencies(), { productIds: fiftyIds, photo: PHOTO })).resolves.toEqual({ status: 'catalog_changed' });
  });

  const fiftyOneIds = Array.from({ length: 51 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`);
  it.each([
    ['no body', undefined],
    ['a list', [NAPOLEON_SMALL_ID]],
    ['another field', { productIds: napoleonIds, photo: PHOTO, position: 1 }],
    ['no photo field', { productIds: napoleonIds }],
    ['no ids field', { photo: PHOTO }],
    ['ids that are not a list', { productIds: NAPOLEON_SMALL_ID, photo: PHOTO }],
    ['no ids', { productIds: [], photo: PHOTO }],
    ['more than 50 ids', { productIds: fiftyOneIds, photo: PHOTO }],
    ['a repeated id', { productIds: [NAPOLEON_SMALL_ID, NAPOLEON_SMALL_ID], photo: PHOTO }],
    ['a repeated id in capitals', { productIds: [NAPOLEON_SMALL_ID, NAPOLEON_SMALL_ID.toUpperCase()], photo: PHOTO }],
    ['an id that is not a UUID', { productIds: ['napoleon'], photo: PHOTO }],
    ['an id that is not text', { productIds: [12], photo: PHOTO }],
    ['a photo name of another form', { productIds: napoleonIds, photo: 'napoleon.jpg' }],
    ['a photo name in capitals', { productIds: napoleonIds, photo: PHOTO.toUpperCase() }],
    ['a photo of another format', { productIds: napoleonIds, photo: PHOTO.replace('.jpg', '.png') }],
    ['a photo that is not text', { productIds: napoleonIds, photo: 7 }],
  ])('answers invalid_photo for %s without reaching the repository (scenario "An invalid request")', async (_case, body) => {
    const dependencies = fakeDependencies();

    await expect(setPhoto(dependencies, body)).resolves.toEqual({ status: 'invalid_photo' });
    expect(repositoryCalls(dependencies)).toBe(0);
  });

  it('checks the body before the business (scenario "Order of the checks when changing a photo")', async () => {
    const dependencies = fakeDependencies({ active: false });

    await expect(setPhoto(dependencies, { productIds: [], photo: PHOTO }, 'not-a-uuid')).resolves.toEqual({ status: 'invalid_photo' });
  });

  it('answers not_found for a malformed business id without reaching the repository, and for an unknown one', async () => {
    const malformed = fakeDependencies();
    await expect(setPhoto(malformed, { productIds: napoleonIds, photo: PHOTO }, 'not-a-uuid')).resolves.toEqual({ status: 'not_found' });
    expect(repositoryCalls(malformed)).toBe(0);

    const unknown = fakeDependencies({ active: false });
    await expect(setPhoto(unknown, { productIds: napoleonIds, photo: PHOTO })).resolves.toEqual({ status: 'not_found' });
    expect(unknown.savePublishedPhoto).not.toHaveBeenCalled();
  });

  it('checks a promoted catalog before the ids', async () => {
    const dependencies = fakeDependencies({ published: publishedCatalog({}, true) });

    await expect(setPhoto(dependencies, { productIds: ['4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d'], photo: PHOTO })).resolves.toEqual({
      status: 'promoted_catalog',
    });
  });
});
