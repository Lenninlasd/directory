import { describe, expect, it, vi } from 'vitest';
import type { DataApi, Execute } from '../../src/db/dataApi.ts';
import { contentFingerprint, type FingerprintProduct } from '../../src/domain/catalogFingerprint.ts';
import { photoNameFor } from '../../src/domain/photoName.ts';
import { promoteCatalog, type PromotionDependencies } from '../../scripts/promote-catalog.ts';
import type { StackSettings } from '../../scripts/migrate.ts';
import { PHOTO_BUCKETS } from '../../scripts/photoStorage.ts';

// business-catalog spec, "Catalog promotion"; add-catalog-api design D-9 and D-10; add-product-photos design D-8,
// D-12, and D-13. Invented products and photos only, fake dev and prod databases, a fake photo storage, and no call
// to AWS or Cloudflare.

const PLACE_ID = 'EXAMPLE_PLACE_ID_1';
const DEV_IMPORT_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const OLD_PROD_IMPORT_ID = '9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a';

// Menu values that must never be printed (scenario "What the command prints").
const menuValues = ['Pan inventado', 'Sopa inventada', 'Café viejo', '2500', '3100', 'Precio inventado', 'Receta inventada'];

interface StoredImport {
  importId: string;
  businessId: string;
  sourceKind: string;
  sourceSha256: string;
  model: string;
  promptVersion: string;
  currency: string;
  contentSha256: string;
  promotedFrom: string | null;
}

type StoredProduct = FingerprintProduct & { importId: string; businessId: string };

const devProducts: FingerprintProduct[] = [
  { position: 0, category: 'Panes', name: 'Pan inventado', variant: null, price: '2500.00', priceNote: null, currency: 'COP', description: 'Receta inventada', photo: null },
  // The gap at position 1 is a product excluded in review.
  { position: 2, category: 'Almuerzos', name: 'Sopa inventada', variant: null, price: null, priceNote: 'Precio inventado', currency: 'COP', description: null, photo: null },
];
const DEV_FINGERPRINT = contentFingerprint(devProducts);

const oldProdProducts: FingerprintProduct[] = [
  { position: 0, category: 'Bebidas', name: 'Café viejo', variant: null, price: '3100.00', priceNote: null, currency: 'COP', description: null, photo: null },
];
const OLD_PROD_FINGERPRINT = contentFingerprint(oldProdProducts);

function devImport(): StoredImport {
  return {
    importId: DEV_IMPORT_ID,
    businessId: 'dev-business',
    sourceKind: 'pdf',
    sourceSha256: 'a'.repeat(64),
    model: 'example-model',
    promptVersion: 'v1',
    currency: 'COP',
    contentSha256: DEV_FINGERPRINT,
    promotedFrom: null,
  };
}

interface FakeEnvironment {
  business: { id: string; name: string } | null;
  imports: StoredImport[];
  products: StoredProduct[];
  executed: string[];
  transactions: number;
  rolledBack: number;
  database: DataApi;
}

function fakeEnvironment(
  state: { business?: { id: string; name: string } | null; imports?: StoredImport[]; products?: StoredProduct[] },
  options: { corruptWrites?: boolean; failWrites?: boolean } = {},
): FakeEnvironment {
  const environment: FakeEnvironment = {
    business: state.business === undefined ? { id: 'business', name: 'Panadería Ejemplo' } : state.business,
    imports: state.imports ?? [],
    products: state.products ?? [],
    executed: [],
    transactions: 0,
    rolledBack: 0,
    database: undefined as unknown as DataApi,
  };
  let nextId = 1;

  const execute: Execute = async (sql, parameters = {}) => {
    const statement = sql.replace(/\s+/g, ' ').trim();
    environment.executed.push(statement);
    const business = environment.business;
    if (statement.includes('LEFT JOIN LATERAL')) {
      if (business === null || parameters.googlePlaceId !== PLACE_ID) {
        return [];
      }
      const latest = environment.imports.at(-1);
      return [
        {
          business_id: business.id,
          name: business.name,
          import_id: latest?.importId ?? null,
          source_kind: latest?.sourceKind ?? null,
          source_sha256: latest?.sourceSha256 ?? null,
          model: latest?.model ?? null,
          prompt_version: latest?.promptVersion ?? null,
          currency: latest?.currency ?? null,
          content_sha256: latest?.contentSha256 ?? null,
        },
      ];
    }
    if (statement.startsWith('SELECT') && statement.includes('FROM products WHERE import_id')) {
      return environment.products
        .filter((product) => product.importId === parameters.importId)
        .sort((first, second) => first.position - second.position)
        .map((product) => ({
          position: product.position,
          category: product.category,
          name: product.name,
          variant: product.variant,
          price: product.price,
          price_note: product.priceNote,
          currency: product.currency,
          description: product.description,
          photo: product.photo ?? null,
        }));
    }
    if (statement.startsWith('INSERT INTO catalog_imports')) {
      if (business === null) {
        return [];
      }
      const importId = `promoted-import-${nextId++}`;
      environment.imports.push({
        importId,
        businessId: parameters.businessId ?? '',
        sourceKind: parameters.sourceKind ?? '',
        sourceSha256: parameters.sourceSha256 ?? '',
        model: parameters.model ?? '',
        promptVersion: parameters.promptVersion ?? '',
        currency: parameters.currency ?? '',
        contentSha256: parameters.contentSha256 ?? '',
        promotedFrom: parameters.promotedFrom ?? null,
      });
      return [{ import_id: importId }];
    }
    if (statement.startsWith('DELETE FROM products')) {
      environment.products = environment.products.filter((product) => product.businessId !== parameters.businessId);
      return [];
    }
    if (statement.includes('INSERT INTO products')) {
      if (options.failWrites) {
        // A database error can quote the failing row, so the command must not print it.
        throw new Error('new row violates check constraint. Failing row contains (Pan inventado, 2500.00)');
      }
      const rows = JSON.parse(parameters.products ?? '[]') as Array<Record<string, unknown>>;
      rows.forEach((row, index) => {
        environment.products.push({
          importId: parameters.importId ?? '',
          businessId: parameters.businessId ?? '',
          position: row.position as number,
          category: row.category as string | null,
          name: row.name as string,
          variant: row.variant as string | null,
          // A corrupted write changes one price, so the fingerprint read back differs.
          price: options.corruptWrites && index === 0 ? '1.00' : (row.price as string | null),
          priceNote: row.price_note as string | null,
          currency: row.currency as 'COP' | 'EUR',
          description: row.description as string | null,
          photo: row.photo as string | null,
        });
      });
      return [{ product_count: rows.length }];
    }
    return [];
  };

  environment.database = {
    execute,
    inTransaction: async (work) => {
      environment.transactions += 1;
      const snapshot = structuredClone({ imports: environment.imports, products: environment.products });
      try {
        return await work(execute);
      } catch (error) {
        environment.rolledBack += 1;
        environment.imports = snapshot.imports;
        environment.products = snapshot.products;
        throw error;
      }
    },
  };
  return environment;
}

function devWithCatalog(): FakeEnvironment {
  return fakeEnvironment({
    business: { id: 'dev-business', name: 'Panadería Ejemplo' },
    imports: [devImport()],
    products: devProducts.map((product) => ({ ...product, importId: DEV_IMPORT_ID, businessId: 'dev-business' })),
  });
}

function prodWithOldCatalog(options: { corruptWrites?: boolean; failWrites?: boolean } = {}): FakeEnvironment {
  return fakeEnvironment(
    {
      business: { id: 'prod-business', name: 'Panadería Ejemplo' },
      imports: [{ ...devImport(), importId: OLD_PROD_IMPORT_ID, businessId: 'prod-business', contentSha256: OLD_PROD_FINGERPRINT }],
      products: oldProdProducts.map((product) => ({ ...product, importId: OLD_PROD_IMPORT_ID, businessId: 'prod-business' })),
    },
    options,
  );
}

// Invented photo files: each name is the SHA-256 of its bytes, as the upload route stores them.
const PAN_BYTES = new TextEncoder().encode('invented photo of a bread');
const PAN_PHOTO = photoNameFor(PAN_BYTES, 'jpg');
const SOPA_BYTES = new TextEncoder().encode('invented photo of a soup');
const SOPA_PHOTO = photoNameFor(SOPA_BYTES, 'webp');

// Two sizes of the bread share one photo, so it is copied once.
const devPhotoProducts: FingerprintProduct[] = [
  { ...(devProducts[0] as FingerprintProduct), photo: PAN_PHOTO },
  { ...(devProducts[1] as FingerprintProduct), photo: SOPA_PHOTO },
  { ...(devProducts[0] as FingerprintProduct), position: 3, variant: 'Grande', photo: PAN_PHOTO },
];
const DEV_PHOTO_FINGERPRINT = contentFingerprint(devPhotoProducts);

function devWithPhotos(): FakeEnvironment {
  return fakeEnvironment({
    business: { id: 'dev-business', name: 'Panadería Ejemplo' },
    imports: [{ ...devImport(), contentSha256: DEV_PHOTO_FINGERPRINT }],
    products: devPhotoProducts.map((product) => ({ ...product, importId: DEV_IMPORT_ID, businessId: 'dev-business' })),
  });
}

/** prod's current catalog already uses the soup's photo, so only the bread's is missing. */
function prodUsingSoupPhoto(): FakeEnvironment {
  const prod = prodWithOldCatalog();
  prod.products = prod.products.map((product) => ({ ...product, photo: SOPA_PHOTO }));
  return prod;
}

interface FakePhotos {
  buckets: Record<string, Map<string, Uint8Array>>;
  /** The files written to the temporary folder. */
  disk: Map<string, Uint8Array>;
  /** Every storage, folder, and transaction step, in order. */
  events: string[];
  created: string[];
  removed: string[];
}

function fakePhotos(devFiles: Record<string, Uint8Array> = { [PAN_PHOTO]: PAN_BYTES, [SOPA_PHOTO]: SOPA_BYTES }): FakePhotos {
  return {
    buckets: { [PHOTO_BUCKETS.dev]: new Map(Object.entries(devFiles)), [PHOTO_BUCKETS.prod]: new Map() },
    disk: new Map(),
    events: [],
    created: [],
    removed: [],
  };
}

const writes = (environment: FakeEnvironment) => environment.executed.filter((sql) => /^(INSERT|UPDATE|DELETE|WITH)/.test(sql));

function fakeDependencies(
  dev: FakeEnvironment,
  prod: FakeEnvironment,
  answer = 'prod',
  photos: FakePhotos = fakePhotos(),
  failures: { upload?: boolean } = {},
) {
  const output: string[] = [];
  const errors: string[] = [];
  // The transaction is recorded with the photo steps, so a test can tell which came first.
  const prodDatabase: DataApi = {
    execute: prod.database.execute,
    inTransaction: (work) => {
      photos.events.push('transaction');
      return prod.database.inTransaction(work);
    },
  };
  const dependencies: PromotionDependencies = {
    readStackSettings: vi.fn(async (stackName: string): Promise<StackSettings> => ({
      clusterArn: stackName,
      secretArn: 'arn:example:secret',
      databaseName: 'alameda',
    })),
    createDatabase: (settings) => (settings.clusterArn === 'alameda-dev' ? dev.database : prodDatabase),
    askConfirmation: vi.fn(async () => answer),
    photoStorage: {
      downloadPhoto: async (bucket, name, file) => {
        photos.events.push(`download ${bucket}/${name}`);
        const bytes = photos.buckets[bucket]?.get(name);
        if (bytes === undefined) {
          throw new Error('Wrangler could not download a photo');
        }
        photos.disk.set(file, bytes);
      },
      uploadPhoto: async (bucket, name, file) => {
        photos.events.push(`upload ${bucket}/${name}`);
        const bytes = photos.disk.get(file);
        if (failures.upload || bytes === undefined) {
          throw new Error('Wrangler could not upload a photo');
        }
        photos.buckets[bucket]?.set(name, bytes);
      },
    },
    createTemporaryFolder: async () => {
      const folder = `/tmp/fake-photos-${photos.created.length}`;
      photos.created.push(folder);
      photos.events.push('create folder');
      return folder;
    },
    removeFolder: async (folder) => {
      photos.removed.push(folder);
      photos.events.push('remove folder');
      for (const file of [...photos.disk.keys()].filter((path) => path.startsWith(`${folder}/`))) {
        photos.disk.delete(file);
      }
    },
    readFile: async (file) => {
      const bytes = photos.disk.get(file);
      if (bytes === undefined) {
        throw new Error(`ENOENT: no such file or directory, open '${file}'`);
      }
      return bytes;
    },
    log: (line) => output.push(line),
    logError: (line) => errors.push(line),
  };
  return { dependencies, output, errors, photos, printed: () => [...output, ...errors].join('\n') };
}

describe('scenario "Dry run"', () => {
  it('prints the business name, the dev product count, and both fingerprints, and writes nothing', async () => {
    const dev = devWithCatalog();
    const prod = prodWithOldCatalog();
    const { dependencies, output } = fakeDependencies(dev, prod);

    const code = await promoteCatalog([PLACE_ID], dependencies);

    expect(code).toBe(0);
    expect(output).toEqual([
      'Business: Panadería Ejemplo',
      'Products in dev: 2',
      `dev fingerprint:  ${DEV_FINGERPRINT}`,
      `prod fingerprint: ${OLD_PROD_FINGERPRINT}`,
      'Photos to copy to prod: 0',
      'Dry run: nothing was written. Run again with --apply to promote this catalog to prod.',
    ]);
    expect(writes(dev)).toEqual([]);
    expect(writes(prod)).toEqual([]);
    expect(dependencies.askConfirmation).not.toHaveBeenCalled();
  });

  it('says when prod has no catalog yet', async () => {
    const { dependencies, output } = fakeDependencies(devWithCatalog(), fakeEnvironment({ business: { id: 'prod-business', name: 'Panadería Ejemplo' } }));

    await promoteCatalog([PLACE_ID], dependencies);

    expect(output).toContain('prod fingerprint: none');
  });

  it('reads both stacks', async () => {
    const { dependencies } = fakeDependencies(devWithCatalog(), prodWithOldCatalog());

    await promoteCatalog([PLACE_ID], dependencies);

    expect(vi.mocked(dependencies.readStackSettings).mock.calls.map(([name]) => name)).toEqual(['alameda-dev', 'alameda-prod']);
  });
});

describe('scenario "Promoting a catalog"', () => {
  it('writes the dev products in prod, in one transaction, after the person types prod', async () => {
    const dev = devWithCatalog();
    const prod = prodWithOldCatalog();
    const { dependencies, output } = fakeDependencies(dev, prod);

    const code = await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(code).toBe(0);
    expect(dependencies.askConfirmation).toHaveBeenCalledExactlyOnceWith("Promoting this catalog to prod. Type 'prod' to continue: ");
    expect(prod.transactions).toBe(1);
    expect(prod.products.map(({ importId: _importId, businessId: _businessId, ...product }) => product)).toEqual(devProducts);
    expect(prod.products.every((product) => product.businessId === 'prod-business')).toBe(true);
    expect(output.at(-1)).toBe(`Promoted to prod: 2 products, fingerprint ${DEV_FINGERPRINT}.`);
  });

  it('records a published import in prod that copies the dev values and names the dev import', async () => {
    const prod = prodWithOldCatalog();
    const { dependencies } = fakeDependencies(devWithCatalog(), prod);

    await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    const promoted = prod.imports.at(-1);
    expect(promoted).toEqual({
      importId: expect.stringMatching(/^promoted-import-/),
      businessId: 'prod-business',
      sourceKind: 'pdf',
      sourceSha256: 'a'.repeat(64),
      model: 'example-model',
      promptVersion: 'v1',
      currency: 'COP',
      contentSha256: DEV_FINGERPRINT,
      promotedFrom: DEV_IMPORT_ID,
    });
    expect(prod.products.every((product) => product.importId === promoted?.importId)).toBe(true);
  });

  it('never writes to dev', async () => {
    const dev = devWithCatalog();
    const { dependencies } = fakeDependencies(dev, prodWithOldCatalog());

    await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(writes(dev)).toEqual([]);
    expect(dev.transactions).toBe(0);
  });
});

describe('scenario "The result does not match"', () => {
  it('rolls back when the products read back from prod give another fingerprint, and prod is as it was', async () => {
    const prod = prodWithOldCatalog({ corruptWrites: true });
    const before = structuredClone({ imports: prod.imports, products: prod.products });
    const { dependencies, errors } = fakeDependencies(devWithCatalog(), prod);

    const code = await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(code).toBe(1);
    expect(prod.rolledBack).toBe(1);
    expect({ imports: prod.imports, products: prod.products }).toEqual(before);
    expect(errors.at(-1)).toBe(
      'The promotion was rolled back: the products written in prod do not match the dev fingerprint. prod was not changed.',
    );
  });

  it('rolls back on a database failure, and never prints the failing row', async () => {
    const prod = prodWithOldCatalog({ failWrites: true });
    const before = structuredClone({ imports: prod.imports, products: prod.products });
    const { dependencies, errors, printed } = fakeDependencies(devWithCatalog(), prod);

    const code = await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(code).toBe(1);
    expect({ imports: prod.imports, products: prod.products }).toEqual(before);
    expect(errors.at(-1)).toBe('The promotion failed and was rolled back. prod was not changed. (Error)');
    expect(printed()).not.toContain('Pan inventado');
  });
});

describe('scenario "Already up to date"', () => {
  it('says so and writes nothing, without asking', async () => {
    const prod = fakeEnvironment({
      business: { id: 'prod-business', name: 'Panadería Ejemplo' },
      imports: [{ ...devImport(), importId: 'promoted-import-0', businessId: 'prod-business', promotedFrom: DEV_IMPORT_ID }],
    });
    const { dependencies, output } = fakeDependencies(devWithCatalog(), prod);

    const code = await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(code).toBe(0);
    expect(output.at(-1)).toBe('prod is up to date: it publishes the same catalog as dev. Nothing was written.');
    expect(writes(prod)).toEqual([]);
    expect(dependencies.askConfirmation).not.toHaveBeenCalled();
  });

  it('changes nothing when run twice (scenario "Comparing the environments")', async () => {
    const dev = devWithCatalog();
    const prod = prodWithOldCatalog();

    await promoteCatalog([PLACE_ID, '--apply'], fakeDependencies(dev, prod).dependencies);
    const state = structuredClone({ imports: prod.imports, products: prod.products });
    const second = fakeDependencies(dev, prod);
    const code = await promoteCatalog([PLACE_ID, '--apply'], second.dependencies);

    expect(code).toBe(0);
    expect(second.output).toContain(`prod fingerprint: ${DEV_FINGERPRINT}`);
    expect({ imports: prod.imports, products: prod.products }).toEqual(state);
  });
});

describe('scenario "Nothing to promote"', () => {
  it.each([
    ['no active business of dev has the place id', () => fakeEnvironment({ business: null }), () => prodWithOldCatalog()],
    ['no active business of prod has the place id', () => devWithCatalog(), () => fakeEnvironment({ business: null })],
    ['the dev business has no published catalog', () => fakeEnvironment({ business: { id: 'dev-business', name: 'Panadería Ejemplo' } }), () => prodWithOldCatalog()],
  ])('refuses before writing anything when %s', async (_case, makeDev, makeProd) => {
    const prod = makeProd();
    const { dependencies, errors } = fakeDependencies(makeDev(), prod);

    const code = await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(code).toBe(1);
    expect(errors.join('\n')).toMatch(/^Refused: /);
    expect(writes(prod)).toEqual([]);
    expect(dependencies.askConfirmation).not.toHaveBeenCalled();
  });
});

describe('scenario "Confirmation not given"', () => {
  it.each(['', 'yes', 'PROD', 'dev'])('stops when the person types %j, and prod does not change', async (answer) => {
    const prod = prodWithOldCatalog();
    const { dependencies, output } = fakeDependencies(devWithCatalog(), prod, answer);

    const code = await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(code).toBe(1);
    expect(output.at(-1)).toBe('Stopped. prod was not changed.');
    expect(writes(prod)).toEqual([]);
  });
});

describe('wrong arguments', () => {
  it.each([[[]], [['--apply']], [[PLACE_ID, 'EXTRA']], [[PLACE_ID, '--force']]])('prints the usage for %j and reads nothing', async (args) => {
    const { dependencies, errors } = fakeDependencies(devWithCatalog(), prodWithOldCatalog());

    const code = await promoteCatalog(args, dependencies);

    expect(code).toBe(1);
    expect(errors.join('\n')).toContain('Usage: node backend/scripts/promote-catalog.ts <google-place-id> [--apply]');
    expect(dependencies.readStackSettings).not.toHaveBeenCalled();
  });
});

describe('scenario "What the command prints"', () => {
  it.each([
    ['a dry run', [PLACE_ID], () => prodWithOldCatalog()],
    ['a promotion', [PLACE_ID, '--apply'], () => prodWithOldCatalog()],
    ['a result that does not match', [PLACE_ID, '--apply'], () => prodWithOldCatalog({ corruptWrites: true })],
    ['a database failure', [PLACE_ID, '--apply'], () => prodWithOldCatalog({ failWrites: true })],
  ])('prints no product name, price, price note, or description in %s', async (_case, args, makeProd) => {
    const { dependencies, printed } = fakeDependencies(devWithCatalog(), makeProd());

    await promoteCatalog(args, dependencies);

    for (const value of menuValues) {
      expect(printed()).not.toContain(value);
    }
  });
});

describe('scenario "Photos of the catalog"', () => {
  it('says in the dry run how many photos prod does not use yet, and copies none', async () => {
    const { dependencies, output, photos } = fakeDependencies(devWithPhotos(), prodUsingSoupPhoto());

    const code = await promoteCatalog([PLACE_ID], dependencies);

    expect(code).toBe(0);
    expect(output).toContain('Photos to copy to prod: 1');
    expect(photos.events).toEqual([]);
  });

  it('counts every photo, once each, when prod has no catalog yet', async () => {
    const prod = fakeEnvironment({ business: { id: 'prod-business', name: 'Panadería Ejemplo' } });
    const { dependencies, output } = fakeDependencies(devWithPhotos(), prod);

    await promoteCatalog([PLACE_ID], dependencies);

    expect(output).toContain('Photos to copy to prod: 2');
  });

  it('after prod is typed, copies the missing photos from dev to prod before the transaction, then promotes them', async () => {
    const prod = prodUsingSoupPhoto();
    const { dependencies, output, photos } = fakeDependencies(devWithPhotos(), prod);

    const code = await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(code).toBe(0);
    expect(photos.events).toEqual([
      'create folder',
      `download alameda-dev-photos/${PAN_PHOTO}`,
      `upload alameda-prod-photos/${PAN_PHOTO}`,
      'remove folder',
      'transaction',
    ]);
    expect(photos.buckets[PHOTO_BUCKETS.prod]?.get(PAN_PHOTO)).toEqual(PAN_BYTES);
    expect(output).toContain('Photo 1 of 1');
    expect(prod.products.map((product) => product.photo)).toEqual([PAN_PHOTO, SOPA_PHOTO, PAN_PHOTO]);
    expect(output.at(-1)).toBe(`Promoted to prod: 3 products, fingerprint ${DEV_PHOTO_FINGERPRINT}.`);
  });

  it.each([
    ['its content does not match its name', { [PAN_PHOTO]: SOPA_BYTES, [SOPA_PHOTO]: SOPA_BYTES }, {}, 'a photo of dev does not match its name'],
    ['it cannot be read from dev', { [SOPA_PHOTO]: SOPA_BYTES }, {}, 'a photo could not be read from dev'],
    ['it cannot be stored in prod', undefined, { upload: true }, 'a photo could not be stored in prod'],
  ])('stops before the transaction when a photo %s (scenario "A photo cannot be copied")', async (_case, devFiles, failures, reason) => {
    const prod = prodUsingSoupPhoto();
    const before = structuredClone({ imports: prod.imports, products: prod.products });
    const { dependencies, errors, photos } = fakeDependencies(devWithPhotos(), prod, 'prod', fakePhotos(devFiles), failures);

    const code = await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(code).toBe(1);
    expect(errors.at(-1)).toBe(`The photos could not be copied: ${reason}. prod was not changed.`);
    expect(photos.events).not.toContain('transaction');
    expect(prod.transactions).toBe(0);
    expect({ imports: prod.imports, products: prod.products }).toEqual(before);
    expect(photos.buckets[PHOTO_BUCKETS.prod]?.size).toBe(0);
  });

  it('deletes the temporary folder in every case', async () => {
    const cases = [
      fakeDependencies(devWithPhotos(), prodUsingSoupPhoto()),
      fakeDependencies(devWithPhotos(), prodUsingSoupPhoto(), 'prod', fakePhotos({ [PAN_PHOTO]: SOPA_BYTES })),
      fakeDependencies(devWithPhotos(), prodUsingSoupPhoto(), 'prod', fakePhotos({})),
      fakeDependencies(devWithPhotos(), prodUsingSoupPhoto(), 'prod', fakePhotos(), { upload: true }),
    ];

    for (const { dependencies, photos } of cases) {
      await promoteCatalog([PLACE_ID, '--apply'], dependencies);
      expect(photos.created).toHaveLength(1);
      expect(photos.removed).toEqual(photos.created);
      expect(photos.disk.size).toBe(0);
    }
  });

  it('copies nothing when the person types another answer (scenario "Confirmation not given")', async () => {
    const { dependencies, photos } = fakeDependencies(devWithPhotos(), prodUsingSoupPhoto(), 'yes');

    const code = await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(code).toBe(1);
    expect(photos.events).toEqual([]);
  });

  it('still promotes a catalog published without photos, with no folder and no copy', async () => {
    const prod = prodWithOldCatalog();
    const { dependencies, photos } = fakeDependencies(devWithCatalog(), prod);

    const code = await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    expect(code).toBe(0);
    expect(photos.events).toEqual(['transaction']);
    expect(prod.products.map((product) => product.photo)).toEqual([null, null]);
  });

  it.each([
    ['a promotion', undefined, {}],
    ['a photo that does not match', { [PAN_PHOTO]: SOPA_BYTES }, {}],
    ['a photo that cannot be stored', undefined, { upload: true }],
  ])('prints no photo name or temporary path in %s (scenario "What the command prints")', async (_case, devFiles, failures) => {
    const { dependencies, printed } = fakeDependencies(devWithPhotos(), prodUsingSoupPhoto(), 'prod', fakePhotos(devFiles), failures);

    await promoteCatalog([PLACE_ID, '--apply'], dependencies);

    for (const value of [PAN_PHOTO.slice(0, 16), SOPA_PHOTO.slice(0, 16), '/tmp/fake-photos']) {
      expect(printed()).not.toContain(value);
    }
  });
});
