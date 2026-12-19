import { describe, expect, it, vi } from 'vitest';
import type { Database, Execute } from '../../src/db/database.ts';
import { EMBEDDING_DIMENSIONS } from '../../src/search/searchSettings.ts';
import { EmbeddingFailed, type Embed } from '../../src/search/voyageClient.ts';
import { embeddings, type EmbeddingsDependencies } from '../../scripts/embeddings.ts';

// semantic-search spec, "Embeddings command" and "Embeddings stay in the database"; add-directory-assistant
// design D-7. Invented businesses and products only, and no call to Voyage AI, AWS, or a database.

const API_KEY = 'test-voyage-key';

interface Write {
  sql: string;
  parameters: Record<string, string>;
}

function businessRecord(number: number) {
  return { id: `business-${number}`, name: `Negocio ${number}`, category: 'Panadería', description: null };
}

function productRecord(number: number) {
  return { id: `product-${number}`, category: 'Pizzas', name: `Pizza ${number}`, variant: 'Mediana', description: null };
}

function records<T>(count: number, record: (number: number) => T): T[] {
  return Array.from({ length: count }, (_, position) => record(position + 1));
}

/** A database that answers the two reads, and records every write and how many writes each transaction held. */
function fakeDatabase(options: { businesses?: number; products?: number; failWrites?: boolean } = {}) {
  const reads: string[] = [];
  const writes: Write[] = [];
  const transactions: number[] = [];
  const execute: Execute = async (sql, parameters = {}) => {
    const statement = sql.replace(/\s+/g, ' ').trim();
    if (statement.startsWith('SELECT')) {
      reads.push(statement);
      return statement.includes('FROM businesses')
        ? records(options.businesses ?? 2, businessRecord)
        : records(options.products ?? 3, productRecord);
    }
    if (options.failWrites) {
      // A database error can quote the value, so the command must not print it.
      throw new Error(`invalid input syntax for type vector: "${parameters.embedding}" of Negocio 1`);
    }
    writes.push({ sql: statement, parameters });
    return [];
  };
  const database: Database = {
    execute,
    inTransaction: async (work) => {
      const before = writes.length;
      const result = await work(execute);
      transactions.push(writes.length - before);
      return result;
    },
  };
  return { database, reads, writes, transactions };
}

/** Embeds each text as a vector that starts with the number at the end of its first line or its name. */
function fakeEmbed(options: { failOnCall?: number } = {}) {
  const calls: { texts: readonly string[]; inputType: string }[] = [];
  const embed: Embed = async (texts, inputType) => {
    calls.push({ texts, inputType });
    if (calls.length === options.failOnCall) {
      throw new EmbeddingFailed('HTTP 429', 429);
    }
    return texts.map((text) => {
      const number = Number(/(?:Negocio|Pizza) (\d+)/.exec(text)?.[1]);
      return Array.from({ length: EMBEDDING_DIMENSIONS }, (_, position) => (position === 0 ? number : 0.5));
    });
  };
  return { embed, calls };
}

function fakeDependencies(
  options: { businesses?: number; products?: number; failWrites?: boolean; failOnCall?: number } = {},
  overrides: Partial<EmbeddingsDependencies> = {},
) {
  const database = fakeDatabase(options);
  const embedder = fakeEmbed(options);
  const output: string[] = [];
  const errors: string[] = [];
  const dependencies: EmbeddingsDependencies = {
    connect: vi.fn(async () => database.database),
    readVoyageKey: vi.fn(async () => API_KEY),
    createEmbedder: vi.fn(() => embedder.embed),
    log: (line) => output.push(line),
    logError: (line) => errors.push(line),
    ...overrides,
  };
  return { dependencies, database, embedder, output, errors, all: () => [...output, ...errors].join('\n') };
}

describe('embeddings: wrong arguments (scenario "Wrong arguments")', () => {
  it.each([
    ['no arguments', []],
    ['an unknown environment', ['staging']],
    ['an unknown environment with --apply', ['staging', '--apply']],
    ['an unknown option', ['dev', '--force']],
    ['a second environment', ['dev', 'prod']],
  ])('prints the usage and reads nothing for %s', async (_case, args) => {
    const { dependencies, database, errors } = fakeDependencies();

    expect(await embeddings(args, dependencies)).toBe(1);

    expect(errors.join('\n')).toContain('Usage: node backend/scripts/embeddings.ts <dev|prod> [--apply]');
    expect(dependencies.connect).not.toHaveBeenCalled();
    expect(dependencies.readVoyageKey).not.toHaveBeenCalled();
    expect(database.reads).toEqual([]);
  });
});

describe('embeddings: dry run (scenario "Dry run")', () => {
  it.each(['dev', 'prod'])('prints how many rows of %s it would embed, and calls and writes nothing', async (environment) => {
    const { dependencies, database, embedder, output } = fakeDependencies({ businesses: 2, products: 3 });

    expect(await embeddings([environment], dependencies)).toBe(0);

    expect(output).toEqual([
      `Embeddings for ${environment}, with voyage-4:`,
      '  Businesses: 2',
      '  Products: 3',
      'Dry run: no text was sent and nothing was written. Run again with --apply to compute them.',
    ]);
    expect(dependencies.connect).toHaveBeenCalledExactlyOnceWith(environment);
    expect(dependencies.readVoyageKey).not.toHaveBeenCalled();
    expect(embedder.calls).toEqual([]);
    expect(database.writes).toEqual([]);
  });

  it('reads only the ids and the embedded fields, of every row (spec, "Embedded text")', async () => {
    const { dependencies, database } = fakeDependencies();

    await embeddings(['dev'], dependencies);

    expect(database.reads).toEqual([
      'SELECT id::text AS id, name AS name, category AS category, description AS description FROM businesses',
      'SELECT id::text AS id, category AS category, name AS name, variant AS variant, description AS description FROM products',
    ]);
  });
});

describe('embeddings: --apply (scenario "Applying")', () => {
  it('reads the key of that environment only, and gives it to the embedder', async () => {
    const { dependencies } = fakeDependencies();

    expect(await embeddings(['dev', '--apply'], dependencies)).toBe(0);

    expect(dependencies.connect).toHaveBeenCalledExactlyOnceWith('dev');
    expect(dependencies.readVoyageKey).toHaveBeenCalledExactlyOnceWith('dev');
    expect(dependencies.createEmbedder).toHaveBeenCalledExactlyOnceWith(API_KEY);
  });

  it('embeds the texts as documents, in batches of at most 128', async () => {
    const { dependencies, embedder } = fakeDependencies({ businesses: 130, products: 3 });

    await embeddings(['dev', '--apply'], dependencies);

    expect(embedder.calls.map((call) => call.texts.length)).toEqual([128, 2, 3]);
    expect(embedder.calls.every((call) => call.inputType === 'document')).toBe(true);
    expect(embedder.calls[0]?.texts[0]).toBe('Negocio 1\nPanadería');
    expect(embedder.calls[2]?.texts[0]).toBe('Pizzas\nPizza 1\nMediana');
  });

  it('writes one UPDATE per row, with its own embedding and the model name', async () => {
    const { dependencies, database } = fakeDependencies({ businesses: 130, products: 3 });

    await embeddings(['dev', '--apply'], dependencies);

    const businessWrites = database.writes.slice(0, 130);
    const productWrites = database.writes.slice(130);
    expect(productWrites).toHaveLength(3);
    for (const [writes, table, kind] of [
      [businessWrites, 'businesses', 'business'],
      [productWrites, 'products', 'product'],
    ] as const) {
      writes.forEach((write, position) => {
        expect(write.sql).toBe(
          `UPDATE ${table} SET embedding = CAST(:embedding AS vector), embedding_model = :model WHERE id = CAST(:id AS uuid)`,
        );
        // The fake embedding of row N starts with N, so this proves that no row got another row's embedding.
        expect(write.parameters.id).toBe(`${kind}-${position + 1}`);
        expect(write.parameters.embedding).toMatch(new RegExp(`^\\[${position + 1}\\.000000,0\\.500000,`));
        expect(write.parameters.model).toBe('voyage-4');
      });
    }
  });

  // Each statement outside a transaction opens its own connection (move-database-to-neon design D-2).
  it('writes each batch in one transaction, so a batch uses one connection', async () => {
    const { dependencies, database } = fakeDependencies({ businesses: 130, products: 3 });

    await embeddings(['dev', '--apply'], dependencies);

    expect(database.transactions).toEqual([128, 2, 3]);
  });

  it('prints how many rows it wrote, and nothing of a text, an embedding, or the key', async () => {
    const { dependencies, output, all } = fakeDependencies({ businesses: 2, products: 3 });

    await embeddings(['dev', '--apply'], dependencies);

    expect(output).toEqual([
      'Embeddings for dev, with voyage-4:',
      '  Businesses: 2',
      '  Products: 3',
      'Wrote the embeddings of 2 businesses and 3 products in dev.',
    ]);
    expectNothingLeaked(all());
  });

  it('calls no embedder when there is no row', async () => {
    const { dependencies, embedder, output } = fakeDependencies({ businesses: 0, products: 0 });

    expect(await embeddings(['dev', '--apply'], dependencies)).toBe(0);

    expect(embedder.calls).toEqual([]);
    expect(output.at(-1)).toBe('Wrote the embeddings of 0 businesses and 0 products in dev.');
  });
});

function expectNothingLeaked(printed: string) {
  for (const hidden of [API_KEY, 'Negocio', 'Panadería', 'Pizza', '0.5', '[1']) {
    expect(printed).not.toContain(hidden);
  }
}

describe('embeddings: failures (scenario "The provider fails")', () => {
  it('stops when the embedder fails, prints the reason, and keeps what it already wrote', async () => {
    const { dependencies, database, embedder, errors, all } = fakeDependencies({
      businesses: 130,
      products: 3,
      failOnCall: 2,
    });

    expect(await embeddings(['dev', '--apply'], dependencies)).toBe(1);

    expect(embedder.calls).toHaveLength(2);
    expect(database.writes).toHaveLength(128);
    expect(errors).toEqual([
      'Voyage AI embedding failed: HTTP 429',
      'Stopped. Some rows may have no new embedding. Run the command again to complete every row.',
    ]);
    expectNothingLeaked(all());
  });

  it('prints only the name of a database error while writing, since it can quote the value', async () => {
    const { dependencies, errors, all } = fakeDependencies({ failWrites: true });

    expect(await embeddings(['dev', '--apply'], dependencies)).toBe(1);

    expect(errors[0]).toBe('The embeddings could not be written. (Error)');
    expectNothingLeaked(all());
  });

  it('stops before embedding anything when the key cannot be read', async () => {
    const { dependencies, database, embedder, errors } = fakeDependencies(
      {},
      {
        readVoyageKey: vi.fn(async () => {
          throw new Error('An error occurred (ParameterNotFound)');
        }),
      },
    );

    expect(await embeddings(['dev', '--apply'], dependencies)).toBe(1);

    expect(errors.join('\n')).toContain('ParameterNotFound');
    expect(embedder.calls).toEqual([]);
    expect(database.writes).toEqual([]);
  });

  it('prints why the environment cannot be read', async () => {
    const { dependencies, errors } = fakeDependencies(
      {},
      {
        connect: vi.fn(async () => {
          throw new Error('Parameter /alameda/dev/database-url has no value');
        }),
      },
    );

    expect(await embeddings(['dev'], dependencies)).toBe(1);
    expect(errors).toEqual(['Parameter /alameda/dev/database-url has no value']);
  });
});
