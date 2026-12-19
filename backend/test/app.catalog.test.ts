import { inspect } from 'node:util';
import serverless from 'serverless-http';
import { describe, expect, it, vi } from 'vitest';
import { createApp, type CatalogRouteDependencies, type EditingDependencies } from '../src/app.ts';
import { contentFingerprint } from '../src/domain/catalogFingerprint.ts';
import type { PublicCatalog, PublicProduct, StoredDraft, StoredDraftItem } from '../src/repositories/catalogRepository.ts';
import {
  publishCatalogDraft,
  readCatalogDraft,
  readPublicCatalog,
  saveCatalogDraftItem,
  updateProductPhoto,
  type CatalogDependencies,
} from '../src/services/catalogService.ts';

// business-catalog spec, "Public catalog", "Admin catalog routes", "Reading the draft", "Saving a draft product",
// "Publishing a catalog", and "Product photo update"; add-catalog-api design D-6, D-7, D-8, and D-13;
// add-product-photos design D-10 to D-12, D-23, and D-24. The routes run the real service over an in-memory
// repository. Every product and photo name here is invented.

/** The photo name of the spec's examples. */
const PHOTO = 'c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg';

const BUSINESS_ID = '0b9d6f3e-6a2c-4c8e-9a51-3f0e2d7c1b4a';
const OTHER_ID = '5e4d3c2b-1a09-4f8e-8d7c-6b5a49382716';
const ADMIN_KEY = 'correct-admin-key-for-tests';
const CATALOG_PATH = `/businesses/${BUSINESS_ID}/catalog`;
const DRAFT_PATH = `${CATALOG_PATH}/draft`;
const PUBLISH_PATH = `${DRAFT_PATH}/publish`;
const itemPath = (position: string | number) => `${DRAFT_PATH}/items/${position}`;
const DRAFT_ROUTE = 'GET /businesses/{id}/catalog/draft';
const SAVE_ROUTE = 'PUT /businesses/{id}/catalog/draft/items/{position}';
const PUBLISH_ROUTE = 'POST /businesses/{id}/catalog/draft/publish';
const PHOTO_PATH = `${CATALOG_PATH}/photo`;
const PHOTO_ROUTE = 'PUT /businesses/{id}/catalog/photo';
/** The import that wrote the published catalog of the in-memory repository. */
const PUBLISHED_IMPORT_ID = 'published-import';

function storedItem(values: Partial<StoredDraftItem> & Pick<StoredDraftItem, 'position' | 'name'>): StoredDraftItem {
  const item = {
    category: 'Bebidas',
    variant: null,
    priceText: null,
    price: null,
    priceNote: null,
    description: null,
    photo: null,
    excluded: false,
    edited: false,
    ...values,
  };
  return { ...item, databasePrice: item.price === null ? null : item.price.toFixed(2) };
}

// The draft of the spec's scenario "A draft with a doubt".
const limonada = storedItem({ position: 0, name: 'Limonada', priceText: '8.000', price: 8000 });
const jugo = storedItem({ position: 1, name: 'Jugo natural', variant: 'Lulo', priceText: '12 mil', price: 12 });
const sopa = storedItem({ position: 2, category: 'Almuerzos', name: 'Sopa del día', priceText: 'Precio del día', priceNote: 'Precio del día' });

function draftOf(items: StoredDraftItem[], revision = 0): StoredDraft {
  return { importId: 'draft-import', revision, currency: 'COP', importedAt: '2026-12-01T15:04:05.000Z', items: structuredClone(items) };
}

interface Store {
  active: boolean;
  draft: StoredDraft | null;
  published: PublicCatalog | null;
  publishedFingerprint: string | null;
  /** The published catalog was written by `promote-catalog`. */
  promoted: boolean;
}

/** The fingerprint of a published catalog, with each product's position in the list and its price as the database's text. */
function fingerprintOfCatalog(catalog: PublicCatalog): string {
  return contentFingerprint(
    catalog.products.map((product, position) => ({
      position,
      category: product.category,
      name: product.name,
      variant: product.variant,
      price: product.price === null ? null : product.price.toFixed(2),
      priceNote: product.priceNote,
      currency: catalog.currency ?? 'COP',
      description: product.description,
      photo: product.photo,
    })),
  );
}

/** An in-memory repository for one business, with the behavior of `catalogRepository.ts`. */
function fakeRepository(store: Store): CatalogDependencies {
  let nextId = 1;
  const isActive = (id: string) => id === BUSINESS_ID && store.active;
  return {
    findPublicCatalog: async (id) => (isActive(id) ? structuredClone(store.published ?? { currency: null, products: [] }) : null),
    findCatalogBusiness: async (id) => {
      if (!isActive(id)) {
        return null;
      }
      const { draft } = store;
      return {
        name: 'Panadería Ejemplo',
        draft:
          draft === null
            ? null
            : { importId: draft.importId, revision: draft.revision, currency: draft.currency, importedAt: draft.importedAt, productCount: draft.items.length },
      };
    },
    findDraft: async (id) => (isActive(id) && store.draft !== null ? structuredClone(store.draft) : null),
    saveDraftItem: async (id, position, fields) => {
      const item = store.draft?.items.find((candidate) => candidate.position === position);
      if (!isActive(id) || store.draft === null || item === undefined) {
        return false;
      }
      Object.assign(item, fields, { edited: true, databasePrice: fields.price === null ? null : fields.price.toFixed(2) });
      store.draft.revision += 1;
      return true;
    },
    publishDraft: async ({ businessId, revision, contentSha256 }) => {
      const { draft } = store;
      if (!isActive(businessId) || draft === null || draft.revision !== revision) {
        return null;
      }
      const products: PublicProduct[] = draft.items
        .filter((item) => !item.excluded)
        .map((item) => ({
          id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`,
          category: item.category,
          name: item.name,
          variant: item.variant,
          price: item.price,
          priceNote: item.priceNote,
          description: item.description,
          photo: item.photo,
        }));
      store.published = { currency: draft.currency, products };
      store.publishedFingerprint = contentSha256;
      store.promoted = false;
      store.draft = null;
      return { productCount: products.length };
    },
    findPublishedCatalog: async (id) => {
      if (!isActive(id)) {
        return null;
      }
      const { published, publishedFingerprint } = store;
      if (published === null || published.currency === null || publishedFingerprint === null) {
        return { published: null };
      }
      const { currency } = published;
      return {
        published: {
          importId: PUBLISHED_IMPORT_ID,
          contentSha256: publishedFingerprint,
          promoted: store.promoted,
          products: published.products.map((product, position) => ({
            id: product.id,
            position,
            category: product.category,
            name: product.name,
            variant: product.variant,
            price: product.price === null ? null : product.price.toFixed(2),
            priceNote: product.priceNote,
            currency,
            description: product.description,
            photo: product.photo,
          })),
        },
      };
    },
    // Like the statement: nothing changes unless the import, its fingerprint, and every product are still the ones read.
    savePublishedPhoto: async ({ businessId, importId, previousContentSha256, contentSha256, productIds, photo }) => {
      const products = store.published?.products.filter((product) => productIds.includes(product.id)) ?? [];
      if (
        !isActive(businessId) ||
        importId !== PUBLISHED_IMPORT_ID ||
        store.publishedFingerprint !== previousContentSha256 ||
        products.length !== productIds.length
      ) {
        return false;
      }
      for (const product of products) {
        product.photo = photo;
      }
      store.publishedFingerprint = contentSha256;
      const draftItems =
        store.draft?.items.filter((item) => products.some((product) => product.category === item.category && product.name === item.name)) ?? [];
      for (const item of draftItems) {
        item.photo = photo;
      }
      if (store.draft !== null && draftItems.length > 0) {
        store.draft.revision += 1;
      }
      return true;
    },
  };
}

function fakes(state: Partial<Store> = {}, catalogOverrides: Partial<CatalogRouteDependencies> = {}) {
  const store: Store = { active: true, draft: draftOf([limonada, jugo]), published: null, publishedFingerprint: null, promoted: false, ...state };
  const repository = fakeRepository(store);
  const repositoryCalls = vi.fn();
  // Every repository call is counted, so a test can show that a refused request read nothing.
  const counted = Object.fromEntries(
    Object.entries(repository).map(([name, fn]) => [
      name,
      (...args: unknown[]) => {
        repositoryCalls(name);
        return (fn as (...values: unknown[]) => unknown)(...args);
      },
    ]),
  ) as unknown as CatalogDependencies;
  const catalog: CatalogRouteDependencies = {
    readPublicCatalog: (input) => readPublicCatalog(input, counted),
    readCatalogDraft: (input) => readCatalogDraft(input, counted),
    saveCatalogDraftItem: (input) => saveCatalogDraftItem(input, counted),
    publishCatalogDraft: (input) => publishCatalogDraft(input, counted),
    updateProductPhoto: (input) => updateProductPhoto(input, counted),
    ...catalogOverrides,
  };
  const editing: EditingDependencies = {
    readAdminKey: vi.fn(async () => ADMIN_KEY),
    interpretBusinessOpeningHours: vi.fn(async () => ({ status: 'not_found' as const })),
    saveBusinessOpeningHours: vi.fn(async () => ({ status: 'not_found' as const })),
    saveBusinessClosedToday: vi.fn(async () => ({ status: 'not_found' as const })),
    logRequest: vi.fn<EditingDependencies['logRequest']>(),
  };
  const logError = vi.fn<(error: unknown) => void>();
  const handler = serverless(createApp({ listBusinesses: async () => [], logError, editing, catalog }));
  return { store, handler, editing, logError, repositoryCalls };
}

type App = ReturnType<typeof fakes>;

interface CallOptions {
  method: 'GET' | 'POST' | 'PUT';
  path: string;
  body?: string;
  authorization?: string | null;
}

/** Calls the app through an API Gateway HTTP API event (payload format 2.0), as the Lambda does. */
async function call(app: App, { method, path, body, authorization = `Bearer ${ADMIN_KEY}` }: CallOptions) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'user-agent': 'test-agent' };
  if (authorization !== null) {
    headers.authorization = authorization;
  }
  const event = {
    version: '2.0',
    routeKey: `${method} ${path}`,
    rawPath: path,
    rawQueryString: '',
    headers,
    body,
    isBase64Encoded: false,
    requestContext: { http: { method, path, protocol: 'HTTP/1.1', sourceIp: '203.0.113.7', userAgent: 'test-agent' } },
  };
  const response = (await app.handler(event, {})) as { statusCode: number; body: string };
  return { status: response.statusCode, body: response.body, json: () => JSON.parse(response.body) as Record<string, unknown> };
}

const readCatalog = (app: App, path = CATALOG_PATH) => call(app, { method: 'GET', path, authorization: null });
const readDraft = (app: App, options: Partial<CallOptions> = {}) => call(app, { method: 'GET', path: DRAFT_PATH, ...options });
const saveItem = (app: App, position: string | number, fields: unknown, options: Partial<CallOptions> = {}) =>
  call(app, { method: 'PUT', path: itemPath(position), body: typeof fields === 'string' ? fields : JSON.stringify(fields), ...options });
const publish = (app: App, body: unknown, options: Partial<CallOptions> = {}) =>
  call(app, { method: 'POST', path: PUBLISH_PATH, body: JSON.stringify(body), ...options });

const jugoFields = { category: 'Bebidas', name: 'Jugo natural', variant: 'Lulo', price: 12000, priceNote: null, description: null, excluded: false };

function everythingLogged(app: App): string {
  return inspect([vi.mocked(app.editing.logRequest).mock.calls, app.logError.mock.calls], { depth: null });
}

function lastLogLine(app: App) {
  return vi.mocked(app.editing.logRequest).mock.calls.at(-1)?.[0];
}

describe('GET /businesses/{id}/catalog (scenario "A published catalog")', () => {
  const published: PublicCatalog = {
    currency: 'COP',
    products: [
      { id: '4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10', category: 'Bebidas', name: 'Limonada', variant: null, price: 8000, priceNote: null, description: null, photo: PHOTO },
      {
        id: '9a3d5e21-7c4b-4f0e-8b6a-2d1c0f9e8a77',
        category: 'Almuerzos',
        name: 'Sopa del día',
        variant: null,
        price: null,
        priceNote: 'Precio del día',
        description: null,
        photo: null,
      },
    ],
  };

  it('returns the published products of an active business with the currency, with no key', async () => {
    const app = fakes({ published });

    const response = await readCatalog(app);

    expect(response.status).toBe(200);
    expect(response.json()).toEqual(published);
  });

  it('gives each product exactly eight fields, the photo as a name or null, never a price text or a doubt', async () => {
    const response = await readCatalog(fakes({ published }));

    const products = response.json().products as Record<string, unknown>[];
    for (const product of products) {
      expect(Object.keys(product).sort()).toEqual(['category', 'description', 'id', 'name', 'photo', 'price', 'priceNote', 'variant']);
    }
    expect(products.map((product) => product.photo)).toEqual([PHOTO, null]);
  });

  it('writes no log line for a successful read', async () => {
    const app = fakes({ published });

    await readCatalog(app);

    expect(app.editing.logRequest).not.toHaveBeenCalled();
    expect(app.logError).not.toHaveBeenCalled();
  });
});

describe('GET /businesses/{id}/catalog, other scenarios', () => {
  it('returns an empty catalog when the business never published one, even with a draft (scenario "No published catalog")', async () => {
    const response = await readCatalog(fakes());

    expect(response.status).toBe(200);
    expect(response.json()).toEqual({ currency: null, products: [] });
  });

  it.each([
    ['an unknown business', `/businesses/${OTHER_ID}/catalog`, {}],
    ['an inactive business', CATALOG_PATH, { active: false }],
    ['a malformed id', '/businesses/not-a-uuid/catalog', {}],
  ])('answers 404 not_found for %s (scenario "An unknown or inactive business")', async (_case, path, state) => {
    const app = fakes(state);

    const response = await readCatalog(app, path);

    expect(response.status).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });

  it('answers 500 internal_error with no details when the catalog cannot be read (scenario "Server failure")', async () => {
    const app = fakes({}, {
      readPublicCatalog: async () => {
        throw new Error('connect ECONNREFUSED internal-host:5432');
      },
    });

    const response = await readCatalog(app);

    expect(response.status).toBe(500);
    expect(response.body).toBe('{"error":"internal_error"}');
    expect(app.logError).toHaveBeenCalledOnce();
  });
});

// Admin catalog routes: "No key", "An unknown or inactive business", "No open draft", "Server failure".
const adminRoutes = [
  ['the draft route', DRAFT_ROUTE, (app: App, options: Partial<CallOptions> = {}) => readDraft(app, options)],
  ['the product route', SAVE_ROUTE, (app: App, options: Partial<CallOptions> = {}) => saveItem(app, 1, jugoFields, options)],
  ['the publish route', PUBLISH_ROUTE, (app: App, options: Partial<CallOptions> = {}) => publish(app, { revision: 0 }, options)],
] as const;

describe.each(adminRoutes)('admin catalog rules on %s', (_name, route, send) => {
  it('answers 401 unauthorized with no key, and reads nothing (scenario "No key")', async () => {
    const app = fakes();

    const response = await send(app, { authorization: null });

    expect(response.status).toBe(401);
    expect(response.json()).toEqual({ error: 'unauthorized' });
    expect(app.repositoryCalls).not.toHaveBeenCalled();
  });

  it('answers 401 unauthorized with a wrong key', async () => {
    const response = await send(fakes(), { authorization: 'Bearer wrong-key' });

    expect(response.status).toBe(401);
  });

  it('answers 404 not_found for an unknown or malformed business (scenario "An unknown or inactive business")', async () => {
    expect((await send(fakes({ active: false }))).json()).toEqual({ error: 'not_found' });
    const malformed = await send(fakes(), {
      path: route.startsWith('GET') ? '/businesses/abc/catalog/draft' : route.startsWith('PUT') ? '/businesses/abc/catalog/draft/items/1' : '/businesses/abc/catalog/draft/publish',
    });
    expect(malformed.status).toBe(404);
    expect(malformed.json()).toEqual({ error: 'not_found' });
  });

  it('answers 404 no_draft for an active business with no open draft (scenario "No open draft")', async () => {
    const response = await send(fakes({ draft: null }));

    expect(response.status).toBe(404);
    expect(response.json()).toEqual({ error: 'no_draft' });
  });

  it('answers 500 internal_error and keeps the details in the logs (scenario "Server failure")', async () => {
    const failing = async () => {
      throw new Error('Database timeout');
    };
    const app = fakes({}, { readCatalogDraft: failing, saveCatalogDraftItem: failing, publishCatalogDraft: failing });

    const response = await send(app);

    expect(response.status).toBe(500);
    expect(response.body).toBe('{"error":"internal_error"}');
    expect(app.logError).toHaveBeenCalledOnce();
    expect(lastLogLine(app)).toMatchObject({ route, outcome: 'error' });
  });

  it('writes one log line with the route, and no key, header, or product value', async () => {
    const app = fakes();

    await send(app);

    expect(app.editing.logRequest).toHaveBeenCalledOnce();
    expect(lastLogLine(app)?.route).toBe(route);
    const logged = everythingLogged(app);
    for (const secret of [ADMIN_KEY, 'Bearer', 'test-agent', '203.0.113.7', 'Limonada', 'Jugo natural', 'Lulo', '12 mil']) {
      expect(logged).not.toContain(secret);
    }
  });
});

describe('GET /businesses/{id}/catalog/draft (requirement "Reading the draft")', () => {
  it('returns the body of the scenario "A draft with a doubt"', async () => {
    const app = fakes({ draft: draftOf([{ ...limonada, photo: PHOTO }, jugo]) });

    const response = await readDraft(app);

    expect(response.status).toBe(200);
    expect(response.json()).toEqual({
      draft: {
        currency: 'COP',
        importedAt: '2026-12-01T15:04:05.000Z',
        revision: 0,
        canPublish: false,
        items: [
          { position: 0, category: 'Bebidas', name: 'Limonada', variant: null, priceText: '8.000', price: 8000, priceNote: null, description: null, photo: PHOTO, excluded: false, edited: false, doubts: [] },
          { position: 1, category: 'Bebidas', name: 'Jugo natural', variant: 'Lulo', priceText: '12 mil', price: 12, priceNote: null, description: null, photo: null, excluded: false, edited: false, doubts: ['mismatch', 'unlikely'] },
        ],
      },
    });
    expect(lastLogLine(app)).toMatchObject({ route: DRAFT_ROUTE, outcome: 'read' });
  });

  it('says it can be published when no product that is not excluded has a blocking doubt (scenario "Can it be published")', async () => {
    const response = await readDraft(fakes({ draft: draftOf([limonada, { ...jugo, excluded: true }, sopa]) }));

    expect(response.json()).toMatchObject({ draft: { canPublish: true } });
  });

  it('says it cannot be published when every product is excluded', async () => {
    const response = await readDraft(fakes({ draft: draftOf([{ ...limonada, excluded: true }]) }));

    expect(response.json()).toMatchObject({ draft: { canPublish: false } });
  });
});

describe('PUT /businesses/{id}/catalog/draft/items/{position} (requirement "Saving a draft product")', () => {
  it('corrects a price: the product has it, is marked as edited, has no mismatch, and the revision is 1 higher (scenario "Correcting a price")', async () => {
    const app = fakes();

    const response = await saveItem(app, 1, jugoFields);

    expect(response.status).toBe(200);
    const draft = response.json().draft as { revision: number; items: Record<string, unknown>[] };
    expect(draft.revision).toBe(1);
    expect(draft.items[1]).toEqual({
      position: 1,
      category: 'Bebidas',
      name: 'Jugo natural',
      variant: 'Lulo',
      priceText: '12 mil',
      price: 12000,
      priceNote: null,
      description: null,
      photo: null,
      excluded: false,
      edited: true,
      doubts: [],
    });
    expect(lastLogLine(app)).toMatchObject({ route: SAVE_ROUTE, outcome: 'saved' });
  });

  it('keeps an excluded product in the draft, and leaves it out of the catalog (scenario "Excluding a product")', async () => {
    const app = fakes();

    const saved = await saveItem(app, 1, { ...jugoFields, price: 12, excluded: true });
    await publish(app, { revision: 1 });

    expect((saved.json().draft as { items: Record<string, unknown>[] }).items[1]).toMatchObject({ excluded: true });
    expect((await readCatalog(app)).json().products).toHaveLength(1);
  });

  it('writes a price note on a product with no price (scenario "Writing a price note")', async () => {
    const response = await saveItem(fakes(), 1, { ...jugoFields, price: null, priceNote: 'Según temporada' });

    expect(response.status).toBe(200);
    expect((response.json().draft as { items: Record<string, unknown>[] }).items[1]).toMatchObject({
      price: null,
      priceNote: 'Según temporada',
      doubts: ['missing_price'],
    });
  });

  it.each([
    ['an eighth field', { ...jugoFields, priceText: '12 mil' }],
    ['a photo field, since a photo changes only with "Product photo update" (scenario "The photo is kept")', { ...jugoFields, photo: PHOTO }],
    ['no excluded field', { category: 'Bebidas', name: 'Jugo natural', variant: 'Lulo', price: 12000, priceNote: null, description: null }],
    ['a price and a price note', { ...jugoFields, priceNote: 'Consultar' }],
    ['excluded that is not true or false', { ...jugoFields, excluded: 'no' }],
    ['a body that is not JSON', '{ not json'],
    ['a body over 4 KB', { ...jugoFields, description: 'x'.repeat(4200) }],
  ])('answers 400 invalid_item for %s, and the draft does not change (scenario "An invalid product")', async (_case, body) => {
    const app = fakes();
    const before = structuredClone(app.store.draft);

    const response = await saveItem(app, 1, body);

    expect(response.status).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_item' });
    expect(app.store.draft).toEqual(before);
    expect(lastLogLine(app)).toMatchObject({ outcome: 'invalid' });
  });

  it.each(['-1', '1.5', 'abc', '2'])('answers 404 not_found for the position %s, and the draft does not change (scenario "A position outside the draft")', async (position) => {
    const app = fakes();
    const before = structuredClone(app.store.draft);

    const response = await saveItem(app, position, jugoFields);

    expect(response.status).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
    expect(app.store.draft).toEqual(before);
  });

  it('answers 200 with the same product twice, and the revision is 2 higher (scenario "Saving twice")', async () => {
    const app = fakes();

    const first = await saveItem(app, 1, jugoFields);
    const second = await saveItem(app, 1, jugoFields);

    expect([first.status, second.status]).toEqual([200, 200]);
    const items = (response: typeof first) => (response.json().draft as { items: unknown[] }).items[1];
    expect(items(second)).toEqual(items(first));
    expect((second.json().draft as { revision: number }).revision).toBe(2);
  });

  it('tells an unknown business from one with no draft', async () => {
    expect((await saveItem(fakes({ active: false }), 1, jugoFields)).json()).toEqual({ error: 'not_found' });
    expect((await saveItem(fakes({ draft: null }), 1, jugoFields)).json()).toEqual({ error: 'no_draft' });
  });

  it('checks the body first, then the business, the open draft, and the position (scenario "Order of the checks when saving")', async () => {
    expect((await saveItem(fakes({ active: false }), 'abc', { name: '' })).json()).toEqual({ error: 'invalid_item' });
    expect((await saveItem(fakes({ draft: null }), 'abc', jugoFields)).json()).toEqual({ error: 'no_draft' });
  });
});

describe('POST /businesses/{id}/catalog/draft/publish (requirement "Publishing a catalog")', () => {
  it('publishes a reviewed draft, serves it, and stores its fingerprint (scenario "Publishing a reviewed draft")', async () => {
    const app = fakes({ draft: draftOf([limonada, { ...jugo, excluded: true }, sopa], 3) });

    const response = await publish(app, { revision: 3 });

    expect(response.status).toBe(200);
    const catalog = response.json().catalog as PublicCatalog;
    expect(catalog.currency).toBe('COP');
    expect(catalog.products.map(({ id: _id, ...product }) => product)).toEqual([
      { category: 'Bebidas', name: 'Limonada', variant: null, price: 8000, priceNote: null, description: null, photo: null },
      { category: 'Almuerzos', name: 'Sopa del día', variant: null, price: null, priceNote: 'Precio del día', description: null, photo: null },
    ]);
    expect((await readCatalog(app)).json()).toEqual(catalog);
    expect(app.store.publishedFingerprint).toBe(
      contentFingerprint([
        { position: 0, category: 'Bebidas', name: 'Limonada', variant: null, price: '8000.00', priceNote: null, currency: 'COP', description: null },
        { position: 2, category: 'Almuerzos', name: 'Sopa del día', variant: null, price: null, priceNote: 'Precio del día', currency: 'COP', description: null },
      ]),
    );
    expect(lastLogLine(app)).toMatchObject({ route: PUBLISH_ROUTE, outcome: 'published' });
  });

  it('publishes the photos with the catalog, and the stored fingerprint covers them (add-product-photos design D-12)', async () => {
    const app = fakes({ draft: draftOf([{ ...limonada, photo: PHOTO }, sopa], 1) });

    const response = await publish(app, { revision: 1 });

    expect(response.status).toBe(200);
    expect((response.json().catalog as PublicCatalog).products.map((product) => product.photo)).toEqual([PHOTO, null]);
    expect(app.store.publishedFingerprint).toBe(
      contentFingerprint([
        { position: 0, category: 'Bebidas', name: 'Limonada', variant: null, price: '8000.00', priceNote: null, currency: 'COP', description: null, photo: PHOTO },
        { position: 2, category: 'Almuerzos', name: 'Sopa del día', variant: null, price: null, priceNote: 'Precio del día', currency: 'COP', description: null },
      ]),
    );
  });

  it('answers 409 doubtful_prices with the positions, and nothing changes (scenario "Doubtful prices")', async () => {
    const app = fakes();

    const response = await publish(app, { revision: 0 });

    expect(response.status).toBe(409);
    expect(response.json()).toEqual({ error: 'doubtful_prices', positions: [1] });
    expect(app.store.published).toBeNull();
    expect(lastLogLine(app)).toMatchObject({ outcome: 'conflict' });
  });

  it('publishes a product with no price with its price note (scenario "A product with no price")', async () => {
    const app = fakes({ draft: draftOf([limonada, sopa]) });

    const response = await publish(app, { revision: 0 });

    expect((response.json().catalog as PublicCatalog).products[1]).toMatchObject({ price: null, priceNote: 'Precio del día' });
  });

  it('answers 409 empty_draft when every product is excluded (scenario "Everything excluded")', async () => {
    const app = fakes({ draft: draftOf([{ ...limonada, excluded: true }]) });

    const response = await publish(app, { revision: 0 });

    expect(response.status).toBe(409);
    expect(response.json()).toEqual({ error: 'empty_draft' });
  });

  it('answers 409 draft_changed for a stale revision, and nothing changes (scenario "The draft changed after it was reviewed")', async () => {
    const app = fakes({ draft: draftOf([limonada]) });
    await saveItem(app, 0, { ...jugoFields, name: 'Limonada', variant: null, price: 8000 });

    const response = await publish(app, { revision: 0 });

    expect(response.status).toBe(409);
    expect(response.json()).toEqual({ error: 'draft_changed' });
    expect(app.store.published).toBeNull();
  });

  it('answers draft_changed before the doubts (scenario "Several problems at once")', async () => {
    const response = await publish(fakes({ draft: draftOf([limonada, jugo], 5) }), { revision: 4 });

    expect(response.json()).toEqual({ error: 'draft_changed' });
  });

  it.each([{}, { revision: '0' }, { revision: 1.5 }, { revision: null }])('answers 400 invalid_request for %j (scenario "A missing or invalid revision")', async (body) => {
    const app = fakes({ draft: draftOf([limonada]) });

    const response = await publish(app, body);

    expect(response.status).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_request' });
    expect(app.store.published).toBeNull();
  });

  it('answers 400 invalid_request for a body that is not JSON', async () => {
    const response = await call(fakes(), { method: 'POST', path: PUBLISH_PATH, body: 'revision=0' });

    expect(response.json()).toEqual({ error: 'invalid_request' });
  });

  it('replaces the catalog with the new draft only, with new ids (scenario "Publishing replaces the catalog")', async () => {
    const app = fakes({ draft: draftOf([limonada]) });
    const first = (await publish(app, { revision: 0 })).json().catalog as PublicCatalog;
    app.store.draft = draftOf([sopa]);

    const second = (await publish(app, { revision: 0 })).json().catalog as PublicCatalog;

    expect(second.products.map((product) => product.name)).toEqual(['Sopa del día']);
    expect(second.products[0]?.id).not.toBe(first.products[0]?.id);
  });
});

describe('PUT /businesses/{id}/catalog/photo (requirement "Product photo update")', () => {
  const PAN_ID = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
  const SMALL_ID = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a';
  const LARGE_ID = '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b';
  const UNKNOWN_ID = '4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d';
  const napoleonIds = [SMALL_ID, LARGE_ID];

  const catalog: PublicCatalog = {
    currency: 'COP',
    products: [
      { id: PAN_ID, category: 'Panes', name: 'Pan de bono', variant: null, price: 2500, priceNote: null, description: null, photo: null },
      { id: SMALL_ID, category: 'Postres', name: 'Napoleón', variant: 'Pequeño', price: 4500, priceNote: null, description: 'Hojaldre y crema.', photo: null },
      { id: LARGE_ID, category: 'Postres', name: 'Napoleón', variant: 'Grande', price: 9000, priceNote: null, description: 'Hojaldre y crema.', photo: null },
    ],
  };

  /** The catalog with these photos, by product id. */
  function catalogWith(photos: Record<string, string | null>): PublicCatalog {
    return { ...catalog, products: catalog.products.map((product) => ({ ...product, photo: photos[product.id] ?? product.photo })) };
  }

  function photoFakes(state: Partial<Store> = {}, catalogOverrides: Partial<CatalogRouteDependencies> = {}) {
    const published = state.published ?? catalog;
    return fakes(
      { draft: null, publishedFingerprint: fingerprintOfCatalog(published), ...state, published: structuredClone(published) },
      catalogOverrides,
    );
  }

  const setPhoto = (app: App, body: unknown, options: Partial<CallOptions> = {}) =>
    call(app, { method: 'PUT', path: PHOTO_PATH, body: typeof body === 'string' ? body : JSON.stringify(body), ...options });

  it('answers 200 with the public catalog, where both sizes have the photo and nothing else changed (scenario "Adding a photo to a published product")', async () => {
    const app = photoFakes();

    const response = await setPhoto(app, { productIds: napoleonIds, photo: PHOTO });

    const expected = catalogWith({ [SMALL_ID]: PHOTO, [LARGE_ID]: PHOTO });
    expect(response.status).toBe(200);
    expect(response.json()).toEqual(expected);
    expect((await readCatalog(app)).json()).toEqual(expected);
    expect(lastLogLine(app)).toMatchObject({ route: PHOTO_ROUTE, outcome: 'saved' });
  });

  it('stores the fingerprint of the products with the new photo (scenario "The fingerprint follows")', async () => {
    const app = photoFakes();

    await setPhoto(app, { productIds: napoleonIds, photo: PHOTO });

    expect(app.store.publishedFingerprint).toBe(fingerprintOfCatalog(catalogWith({ [SMALL_ID]: PHOTO, [LARGE_ID]: PHOTO })));
    expect(app.store.publishedFingerprint).not.toBe(fingerprintOfCatalog(catalog));
  });

  it("gives the photo to the open draft's products of the same category and name, and adds 1 to its revision (scenario \"An open draft\")", async () => {
    const small = storedItem({ position: 0, category: 'Postres', name: 'Napoleón', variant: 'Pequeño', price: 4500 });
    const otherCategory = storedItem({ position: 1, category: 'Tortas', name: 'Napoleón', price: 30000 });
    const app = photoFakes({ draft: draftOf([small, otherCategory, limonada], 3) });

    await setPhoto(app, { productIds: napoleonIds, photo: PHOTO });

    expect(app.store.draft?.revision).toBe(4);
    expect(app.store.draft?.items.map((item) => item.photo)).toEqual([PHOTO, null, null]);
  });

  it('removes a photo with null', async () => {
    const app = photoFakes({ published: catalogWith({ [SMALL_ID]: PHOTO, [LARGE_ID]: PHOTO }) });

    const response = await setPhoto(app, { productIds: napoleonIds, photo: null });

    expect(response.status).toBe(200);
    expect(response.json()).toEqual(catalog);
    expect(app.store.publishedFingerprint).toBe(fingerprintOfCatalog(catalog));
  });

  it.each([
    ['another field', { productIds: napoleonIds, photo: PHOTO, name: 'Napoleón' }],
    ['no photo field', { productIds: napoleonIds }],
    ['no ids', { productIds: [], photo: PHOTO }],
    ['a repeated id', { productIds: [SMALL_ID, SMALL_ID], photo: PHOTO }],
    ['an id that is not a UUID', { productIds: ['abc'], photo: PHOTO }],
    ['a photo of another form', { productIds: napoleonIds, photo: 'https://example.com/napoleon.jpg' }],
    ['a body that is not JSON', 'photo=napoleon.jpg'],
  ])('answers 400 invalid_photo for %s, and nothing changes (scenario "An invalid request")', async (_case, body) => {
    const app = photoFakes();

    const response = await setPhoto(app, body);

    expect(response.status).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_photo' });
    expect(app.store.published).toEqual(catalog);
    expect(lastLogLine(app)).toMatchObject({ route: PHOTO_ROUTE, outcome: 'invalid' });
  });

  it('answers 401 unauthorized with no key or a wrong one, and reads nothing', async () => {
    const app = photoFakes();

    const missing = await setPhoto(app, { productIds: napoleonIds, photo: PHOTO }, { authorization: null });
    const wrong = await setPhoto(app, { productIds: napoleonIds, photo: PHOTO }, { authorization: 'Bearer wrong-key' });

    expect([missing.status, wrong.status]).toEqual([401, 401]);
    expect(missing.json()).toEqual({ error: 'unauthorized' });
    expect(app.repositoryCalls).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown business', `/businesses/${OTHER_ID}/catalog/photo`, {}],
    ['an inactive business', PHOTO_PATH, { active: false }],
    ['a malformed id', '/businesses/abc/catalog/photo', {}],
  ])('answers 404 not_found for %s', async (_case, path, state) => {
    const response = await setPhoto(photoFakes(state), { productIds: napoleonIds, photo: PHOTO }, { path });

    expect(response.status).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });

  it('answers 409 promoted_catalog for a catalog written by promote-catalog, and nothing changes (scenario "A promoted catalog")', async () => {
    const app = photoFakes({ promoted: true });

    const response = await setPhoto(app, { productIds: napoleonIds, photo: PHOTO });

    expect(response.status).toBe(409);
    expect(response.json()).toEqual({ error: 'promoted_catalog' });
    expect(app.store.published).toEqual(catalog);
    expect(lastLogLine(app)).toMatchObject({ route: PHOTO_ROUTE, outcome: 'conflict' });
  });

  it.each([
    ['an id that is not published', {}, [SMALL_ID, UNKNOWN_ID]],
    ['a business that never published', { published: { currency: null, products: [] }, publishedFingerprint: null }, [SMALL_ID]],
  ])('answers 409 catalog_changed for %s, and nothing changes (scenario "Products that are no longer published")', async (_case, state: Partial<Store>, productIds) => {
    const app = photoFakes(state);

    const response = await setPhoto(app, { productIds, photo: PHOTO });

    expect(response.status).toBe(409);
    expect(response.json()).toEqual({ error: 'catalog_changed' });
    expect(app.store.published?.products.every((product) => product.photo === null)).toBe(true);
  });

  it('answers in the order of the checks (scenario "Order of the checks when changing a photo")', async () => {
    const invalidAndUnknown = await setPhoto(photoFakes({ active: false }), { productIds: [], photo: PHOTO });
    const unknownBusinessAndId = await setPhoto(photoFakes({ active: false }), { productIds: [UNKNOWN_ID], photo: PHOTO });
    const promotedAndUnknownId = await setPhoto(photoFakes({ promoted: true }), { productIds: [UNKNOWN_ID], photo: PHOTO });

    expect(invalidAndUnknown.json()).toEqual({ error: 'invalid_photo' });
    expect(unknownBusinessAndId.json()).toEqual({ error: 'not_found' });
    expect(promotedAndUnknownId.json()).toEqual({ error: 'promoted_catalog' });
  });

  it('answers 500 internal_error when the database fails, and keeps the details in the logs (scenario "Logs and failures")', async () => {
    const app = photoFakes({}, {
      updateProductPhoto: async () => {
        throw new Error('Database timeout');
      },
    });

    const response = await setPhoto(app, { productIds: napoleonIds, photo: PHOTO });

    expect(response.status).toBe(500);
    expect(response.body).toBe('{"error":"internal_error"}');
    expect(app.logError).toHaveBeenCalledOnce();
    expect(lastLogLine(app)).toMatchObject({ route: PHOTO_ROUTE, outcome: 'error' });
  });

  it('writes one log line with the route, and no key, header, id, photo name, or product value', async () => {
    const app = photoFakes();

    await setPhoto(app, { productIds: napoleonIds, photo: PHOTO });

    expect(app.editing.logRequest).toHaveBeenCalledOnce();
    expect(lastLogLine(app)?.route).toBe(PHOTO_ROUTE);
    const logged = everythingLogged(app);
    for (const secret of [ADMIN_KEY, 'Bearer', 'test-agent', '203.0.113.7', SMALL_ID, LARGE_ID, PHOTO, 'Napoleón', 'Pequeño']) {
      expect(logged).not.toContain(secret);
    }
  });
});
