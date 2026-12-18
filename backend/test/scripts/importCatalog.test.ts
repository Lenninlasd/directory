import { describe, expect, it, vi } from 'vitest';
import type { DataApi, Execute } from '../../src/db/dataApi.ts';
import { importCatalog, type CatalogImportDependencies } from '../../scripts/import-catalog.ts';
import type { StackSettings } from '../../scripts/migrate.ts';

// business-catalog spec, "Catalog import command", "All or nothing for catalogs", "One open draft per business",
// "Import record for catalogs", and "Photos kept by an import"; add-catalog-api design D-1 and D-11;
// add-product-photos design D-25. An invented menu only, and no call to AWS.

const BUSINESS_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';
const IMPORT_ID = '7d2c9a10-3b4e-4f5a-8c6d-1e2f3a4b5c6d';
const PHOTO = 'c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg';
const OTHER_PHOTO = '0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0.webp';

/** A published product as the public catalog read returns it. */
function publishedRecord(category: string | null, name: string, photo: string | null): Record<string, unknown> {
  return { id: '4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10', category, name, variant: null, price: '1000.00', price_note: null, currency: 'COP', description: null, photo };
}

/** What the public catalog read returns for an active business that never published. */
const NEVER_PUBLISHED = [{ ...publishedRecord(null, 'x', null), id: null, name: null, currency: null, price: null }];

// Menu values that must never be printed (scenario "What the command prints").
const menuValues = ['Arepa inventada', 'Jugo inventado', 'Sopa inventada', '7.500', '7500', '12 mil', 'Precio inventado', 'Receta inventada'];

const validFile = JSON.stringify({
  model: 'example-model',
  promptVersion: 'v1',
  source: { kind: 'pdf', sha256: 'a'.repeat(64) },
  extraction: {
    isMenu: true,
    currency: 'COP',
    categories: [
      {
        name: 'Comidas',
        products: [
          { name: 'Arepa inventada', variant: null, priceText: '7.500', price: 7500, description: 'Receta inventada' },
          // A conversion mistake: mismatch and unlikely, so it blocks publishing.
          { name: 'Jugo inventado', variant: null, priceText: '12 mil', price: 12, description: null },
          { name: 'Sopa inventada', variant: null, priceText: 'Precio inventado', price: null, description: null },
        ],
      },
    ],
  },
});

const invalidFile = JSON.stringify({
  ...JSON.parse(validFile),
  extraction: {
    isMenu: true,
    currency: 'COP',
    categories: [{ name: 'Comidas', products: [{ name: 'Arepa inventada', variant: null, priceText: '7.500', price: -7500, description: null }] }],
  },
});

interface FakeDatabase {
  database: DataApi;
  executed: string[];
  parameters: Record<string, string>[];
  transactions: number;
  rolledBack: number;
}

function fakeDatabase(
  options: {
    business?: Record<string, unknown> | null;
    published?: Record<string, unknown>[];
    failInsert?: boolean;
    insertResult?: Record<string, unknown>[];
  } = {},
): FakeDatabase {
  const fake: FakeDatabase = { database: undefined as unknown as DataApi, executed: [], parameters: [], transactions: 0, rolledBack: 0 };
  const business =
    options.business === undefined
      ? { name: 'Panadería Ejemplo', import_id: null, revision: null, currency: null, imported_at: null, product_count: 0 }
      : options.business;
  const execute: Execute = async (sql, parameters = {}) => {
    const statement = sql.trim();
    fake.executed.push(statement);
    fake.parameters.push(parameters);
    if (statement.includes('LEFT JOIN catalog_imports AS draft')) {
      return business === null ? [] : [business];
    }
    if (statement.includes('LEFT JOIN products AS product')) {
      return options.published ?? NEVER_PUBLISHED;
    }
    if (statement.startsWith('WITH new_import')) {
      if (options.failInsert) {
        // A database error can quote the failing row, so the command must not print it.
        throw new Error('new row violates check constraint. Failing row contains (Arepa inventada, 7500)');
      }
      return options.insertResult ?? [{ import_id: IMPORT_ID, product_count: 3 }];
    }
    return [];
  };
  fake.database = {
    execute,
    inTransaction: async (work) => {
      fake.transactions += 1;
      try {
        return await work(execute);
      } catch (error) {
        fake.rolledBack += 1;
        throw error;
      }
    },
  };
  return fake;
}

const writes = (fake: FakeDatabase) => fake.executed.filter((sql) => /^(INSERT|UPDATE|DELETE|WITH)/.test(sql));

const settings: StackSettings = { clusterArn: 'arn:example:cluster', secretArn: 'arn:example:secret', databaseName: 'alameda' };

function fakeDependencies(fake: FakeDatabase = fakeDatabase(), file: string = validFile) {
  const output: string[] = [];
  const errors: string[] = [];
  const dependencies: CatalogImportDependencies = {
    readStackSettings: vi.fn(async () => settings),
    createDatabase: vi.fn(() => fake.database),
    readFile: vi.fn(() => new TextEncoder().encode(file)),
    log: (line) => output.push(line),
    logError: (line) => errors.push(line),
  };
  return { dependencies, output, errors, printed: () => [...output, ...errors].join('\n') };
}

describe('scenario "Dry run"', () => {
  it('prints the business name, the number of products, each doubt, and whether a draft would be replaced', async () => {
    const fake = fakeDatabase();
    const { dependencies, output, errors } = fakeDependencies(fake);

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json'], dependencies);

    expect(code).toBe(0);
    expect(errors).toEqual([]);
    expect(output).toEqual([
      'Business: Panadería Ejemplo',
      'Products: 3',
      'Products keeping a published photo: 0',
      'Doubts: half_name 0, missing_price 1, no_source 0, unverified 0, mismatch 1, unlikely 1',
      'Products that block publishing: 1 (positions 1)',
      'Open draft: none',
      'Dry run: nothing was written. Run again with --apply to open this draft.',
    ]);
  });

  it('reads dev only, and writes nothing', async () => {
    const fake = fakeDatabase();
    const { dependencies } = fakeDependencies(fake);

    await importCatalog(['dev', BUSINESS_ID, 'menu.json'], dependencies);

    expect(dependencies.readStackSettings).toHaveBeenCalledExactlyOnceWith('alameda-dev');
    expect(writes(fake)).toEqual([]);
    expect(fake.transactions).toBe(0);
  });

  it('says when an open draft would be replaced', async () => {
    const fake = fakeDatabase({
      business: {
        name: 'Panadería Ejemplo',
        import_id: IMPORT_ID,
        revision: 5,
        currency: 'COP',
        imported_at: '2026-12-01T15:04:05.000Z',
        product_count: 40,
      },
    });
    const { dependencies, output } = fakeDependencies(fake);

    await importCatalog(['dev', BUSINESS_ID, 'menu.json'], dependencies);

    expect(output).toContain('Open draft: one with 40 products would be replaced, with its edits');
  });
});

describe('scenario "Applying a valid file"', () => {
  it('discards the open draft and opens the new one in one transaction, and prints the same summary', async () => {
    const fake = fakeDatabase();
    const { dependencies, output } = fakeDependencies(fake);

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    expect(code).toBe(0);
    expect(fake.transactions).toBe(1);
    expect(writes(fake).map((sql) => sql.split(/\s+/).slice(0, 3).join(' '))).toEqual([
      'UPDATE catalog_imports SET',
      'WITH new_import AS',
    ]);
    expect(output.slice(0, 6)).toEqual([
      'Business: Panadería Ejemplo',
      'Products: 3',
      'Products keeping a published photo: 0',
      'Doubts: half_name 0, missing_price 1, no_source 0, unverified 0, mismatch 1, unlikely 1',
      'Products that block publishing: 1 (positions 1)',
      'Open draft: none',
    ]);
    expect(output.at(-1)).toBe('Applied to dev: a draft with 3 products is open for review.');
  });

  it('rolls back when the database stores another number of products than the file has', async () => {
    const fake = fakeDatabase({ insertResult: [{ import_id: IMPORT_ID, product_count: 2 }] });
    const { dependencies, errors } = fakeDependencies(fake);

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    expect(code).toBe(1);
    expect(fake.rolledBack).toBe(1);
    expect(errors.at(-1)).toMatch(/rolled back/);
  });

  it('rolls back when the business stopped being active before the draft was written', async () => {
    const fake = fakeDatabase({ insertResult: [] });
    const { dependencies, errors } = fakeDependencies(fake);

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    expect(code).toBe(1);
    expect(fake.rolledBack).toBe(1);
    expect(errors.at(-1)).toMatch(/rolled back/);
  });
});

describe('scenario "Importing into prod"', () => {
  it('refuses before reading the file or the database, and points to promotion', async () => {
    const { dependencies, errors } = fakeDependencies();

    const code = await importCatalog(['prod', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    expect(code).toBe(1);
    expect(dependencies.readFile).not.toHaveBeenCalled();
    expect(dependencies.readStackSettings).not.toHaveBeenCalled();
    expect(errors.join('\n')).toContain('promote-catalog');
  });
});

describe('scenario "Wrong arguments"', () => {
  it.each([
    [[]],
    [['dev']],
    [['dev', BUSINESS_ID]],
    [['staging', BUSINESS_ID, 'menu.json']],
    [['dev', BUSINESS_ID, 'menu.json', 'extra.json']],
    [['dev', BUSINESS_ID, 'menu.json', '--force']],
  ])('prints the usage or the reason for %j, and reads nothing', async (args) => {
    const { dependencies, errors } = fakeDependencies();

    const code = await importCatalog(args, dependencies);

    expect(code).toBe(1);
    expect(errors.join('\n')).toContain('Usage: node backend/scripts/import-catalog.ts dev <business-id> <file> [--apply]');
    expect(dependencies.readFile).not.toHaveBeenCalled();
    expect(dependencies.readStackSettings).not.toHaveBeenCalled();
  });

  it('says why when the file cannot be read, and reads no environment', async () => {
    const { dependencies, errors } = fakeDependencies();
    vi.mocked(dependencies.readFile).mockImplementation(() => {
      throw new Error('ENOENT: no such file or directory');
    });

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json'], dependencies);

    expect(code).toBe(1);
    expect(errors.join('\n')).toContain('Cannot read the file: ENOENT');
    expect(dependencies.readStackSettings).not.toHaveBeenCalled();
  });
});

describe('scenario "An unknown or inactive business"', () => {
  it('refuses an id that is not a UUID before reading anything', async () => {
    const { dependencies, errors } = fakeDependencies();

    const code = await importCatalog(['dev', 'panaderia', 'menu.json'], dependencies);

    expect(code).toBe(1);
    expect(errors.join('\n')).toContain('is not a business id');
    expect(dependencies.readStackSettings).not.toHaveBeenCalled();
  });

  it('refuses an id of no active business of dev, and writes nothing', async () => {
    const fake = fakeDatabase({ business: null });
    const { dependencies, errors } = fakeDependencies(fake);

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    expect(code).toBe(1);
    expect(errors.join('\n')).toContain('Refused: no active business of dev has the id');
    expect(writes(fake)).toEqual([]);
    expect(fake.transactions).toBe(0);
  });
});

describe('scenario "One invalid product" (All or nothing for catalogs)', () => {
  it('lists the problem with its position and field, reads no environment, and writes nothing', async () => {
    const fake = fakeDatabase();
    const { dependencies, errors } = fakeDependencies(fake, invalidFile);

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    expect(code).toBe(1);
    expect(errors).toEqual([
      'Product at position 0, price: must be null or a number from 0 to 9999999999.99 with at most two decimals',
      'Refused: 1 problem. Nothing was written.',
    ]);
    expect(dependencies.readStackSettings).not.toHaveBeenCalled();
    expect(fake.executed).toEqual([]);
  });
});

describe('scenario "A failure while writing"', () => {
  it('rolls back, exits with a non-zero code, and never prints the failing row', async () => {
    const fake = fakeDatabase({ failInsert: true });
    const { dependencies, errors, printed } = fakeDependencies(fake);

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    expect(code).toBe(1);
    expect(fake.rolledBack).toBe(1);
    expect(errors.at(-1)).toBe('The import failed and was rolled back. Nothing was written. (Error)');
    expect(printed()).not.toContain('Arepa');
  });
});

describe('scenario "What the command prints"', () => {
  it.each([
    ['a dry run', ['dev', BUSINESS_ID, 'menu.json'], validFile, {}],
    ['an applied file', ['dev', BUSINESS_ID, 'menu.json', '--apply'], validFile, {}],
    ['a refused file', ['dev', BUSINESS_ID, 'menu.json'], invalidFile, {}],
    ['a failure while writing', ['dev', BUSINESS_ID, 'menu.json', '--apply'], validFile, { failInsert: true }],
  ])('prints no product name, price, price text, price note, or description in %s', async (_case, args, file, options) => {
    const { dependencies, printed } = fakeDependencies(fakeDatabase(options), file);

    await importCatalog(args, dependencies);

    for (const value of menuValues) {
      expect(printed()).not.toContain(value);
    }
  });
});

describe('requirement "Photos kept by an import"', () => {
  // "Arepa inventada" is published in the same category with a photo; "Jugo inventado" only in another category.
  const published = [
    publishedRecord('Comidas', 'Arepa inventada', null),
    publishedRecord('Comidas', 'Arepa inventada', PHOTO),
    publishedRecord('Bebidas', 'Jugo inventado', OTHER_PHOTO),
  ];

  it('says in the dry run how many products would keep a published photo, and writes nothing (scenario "What the dry run says")', async () => {
    const fake = fakeDatabase({ published });
    const { dependencies, output } = fakeDependencies(fake);

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json'], dependencies);

    expect(code).toBe(0);
    expect(output).toContain('Products keeping a published photo: 1');
    expect(writes(fake)).toEqual([]);
  });

  it('reads the published photos of that business before it opens the draft', async () => {
    const fake = fakeDatabase({ published });
    const { dependencies } = fakeDependencies(fake);

    await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    const read = fake.executed.findIndex((sql) => sql.includes('LEFT JOIN products AS product'));
    const opened = fake.executed.findIndex((sql) => sql.startsWith('WITH new_import'));
    expect(read).toBeGreaterThan(-1);
    expect(read).toBeLessThan(opened);
    expect(fake.parameters[read]).toEqual({ businessId: BUSINESS_ID });
  });

  it('opens the draft with the kept photos, by category and name (scenario "A new menu over a catalog with photos")', async () => {
    const fake = fakeDatabase({ published });
    const { dependencies } = fakeDependencies(fake);

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    expect(code).toBe(0);
    const opened = fake.executed.findIndex((sql) => sql.startsWith('WITH new_import'));
    const items = JSON.parse(fake.parameters[opened]?.items ?? '[]') as { photo: string | null }[];
    expect(items.map((product) => product.photo)).toEqual([PHOTO, null, null]);
  });

  it('opens the draft with no photos when the business never published', async () => {
    const fake = fakeDatabase();
    const { dependencies } = fakeDependencies(fake);

    await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    const opened = fake.executed.findIndex((sql) => sql.startsWith('WITH new_import'));
    const items = JSON.parse(fake.parameters[opened]?.items ?? '[]') as { photo: string | null }[];
    expect(items.map((product) => product.photo)).toEqual([null, null, null]);
  });

  it('refuses a file with a photo field before reading dev (scenario "A file with a photo field")', async () => {
    const withPhoto = JSON.parse(validFile) as { extraction: { categories: { products: Record<string, unknown>[] }[] } };
    const [first] = withPhoto.extraction.categories[0]?.products ?? [];
    if (first !== undefined) {
      first.photo = PHOTO;
    }
    const fake = fakeDatabase({ published });
    const { dependencies, errors } = fakeDependencies(fake, JSON.stringify(withPhoto));

    const code = await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    expect(code).toBe(1);
    expect(errors.at(-1)).toMatch(/^Refused: /);
    expect(dependencies.readStackSettings).not.toHaveBeenCalled();
    expect(fake.executed).toEqual([]);
  });

  it('never prints a photo name', async () => {
    const { dependencies, printed } = fakeDependencies(fakeDatabase({ published }));

    await importCatalog(['dev', BUSINESS_ID, 'menu.json', '--apply'], dependencies);

    expect(printed()).not.toContain(PHOTO.slice(0, 16));
  });
});
