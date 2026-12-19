import { describe, expect, it, vi } from 'vitest';
import { copyAuroraToNeon, type CopyDependencies } from '../../scripts/copy-aurora-to-neon.ts';
import type { Database, Execute } from '../../src/db/database.ts';

// move-database-to-neon design D-10: the temporary copy of `dev`. Invented rows only, and no AWS or database.

const TABLES = ['businesses', 'business_imports', 'catalog_imports', 'catalog_import_items', 'products'];

type Counts = Partial<Record<string, number>>;

const rowText = (table: string, number: number) => `{"id": "${table}-${number}", "name": "Panadería Ejemplo", "price": 12000.50}`;

/** Aurora: answers each page of a table with its rows as JSON text. */
function fakeAurora(counts: Counts) {
  const statements: string[] = [];
  const execute: Execute = async (sql, parameters = {}) => {
    statements.push(sql);
    const table = / FROM (\w+)/.exec(sql)?.[1] ?? '';
    const limit = Number(/LIMIT (\d+)/.exec(sql)?.[1]);
    const offset = Number(parameters.offset);
    const rows = Array.from({ length: counts[table] ?? 0 }, (_, position) => ({ row: rowText(table, position + 1) }));
    return rows.slice(offset, offset + limit);
  };
  return { execute, statements };
}

/** Neon: counts its rows, and records every insert with the transaction it belongs to. */
function fakeNeon(counts: Counts = {}, failOnTable?: string) {
  const inserts: { table: string; sql: string; rows: string }[] = [];
  const state = { transactions: 0, committed: 0 };
  const read: Execute = async (sql) => {
    const table = / FROM (\w+)/.exec(sql)?.[1] ?? '';
    return [{ count: String(counts[table] ?? 0) }];
  };
  const database: Database = {
    execute: read,
    inTransaction: async (work) => {
      state.transactions += 1;
      const result = await work(async (sql, parameters = {}) => {
        const table = /^INSERT INTO (\w+)/.exec(sql)?.[1] ?? '';
        if (table === failOnTable) {
          throw new Error(`invalid value "Panadería Ejemplo" in ${table}`);
        }
        inserts.push({ table, sql, rows: parameters.rows ?? '' });
        return [];
      });
      state.committed += 1;
      return result;
    },
  };
  return { database, inserts, state };
}

function fakeDependencies(aurora = fakeAurora({}), neon = fakeNeon()) {
  const output: string[] = [];
  const errors: string[] = [];
  const dependencies: CopyDependencies = {
    connectToAurora: vi.fn(async () => aurora.execute),
    connectToNeon: vi.fn(async () => neon.database),
    log: (line) => output.push(line),
    logError: (line) => errors.push(line),
  };
  return { dependencies, aurora, neon, output, errors, all: () => [...output, ...errors].join('\n') };
}

const someRows = { businesses: 2, business_imports: 1, catalog_imports: 1, catalog_import_items: 3, products: 3 };

describe('copyAuroraToNeon: dry run', () => {
  it('prints the rows of each table and writes nothing', async () => {
    const { dependencies, neon, output, errors } = fakeDependencies(fakeAurora(someRows));

    expect(await copyAuroraToNeon([], dependencies)).toBe(0);

    expect(errors).toEqual([]);
    expect(output).toEqual([
      'Rows of dev in Aurora:',
      '  businesses: 2',
      '  business_imports: 1',
      '  catalog_imports: 1',
      '  catalog_import_items: 3',
      '  products: 3',
      'Dry run: nothing was written. Run again with --apply to copy these rows to Neon.',
    ]);
    expect(neon.state.transactions).toBe(0);
  });

  it.each([[['dev']], [['--force']], [['--apply', 'prod']]])('prints the usage for %j and connects to nothing', async (args) => {
    const { dependencies, errors } = fakeDependencies();

    expect(await copyAuroraToNeon(args, dependencies)).toBe(1);

    expect(errors).toEqual(['Usage: node backend/scripts/copy-aurora-to-neon.ts [--apply]']);
    expect(dependencies.connectToAurora).not.toHaveBeenCalled();
    expect(dependencies.connectToNeon).not.toHaveBeenCalled();
  });
});

describe('copyAuroraToNeon: --apply', () => {
  it('inserts the tables in foreign key order, in one transaction', async () => {
    const { dependencies, neon, output } = fakeDependencies(fakeAurora(someRows));

    expect(await copyAuroraToNeon(['--apply'], dependencies)).toBe(0);

    expect(neon.inserts.map((insert) => insert.table)).toEqual(TABLES);
    expect(neon.state).toEqual({ transactions: 1, committed: 1 });
    expect(output.at(-1)).toBe(
      'Copied to Neon, without embeddings. Run "node backend/scripts/embeddings.ts dev --apply" to compute them.',
    );
  });

  it('inserts each row as Aurora wrote it, so ids are kept and no number is rounded', async () => {
    const { dependencies, neon } = fakeDependencies(fakeAurora(someRows));

    await copyAuroraToNeon(['--apply'], dependencies);

    expect(neon.inserts[0]?.rows).toBe(`[${rowText('businesses', 1)},${rowText('businesses', 2)}]`);
    expect(neon.inserts[0]?.sql).toBe(
      'INSERT INTO businesses SELECT * FROM jsonb_populate_recordset(NULL::businesses, CAST(:rows AS jsonb))',
    );
  });

  it('leaves the embedding columns out of every read, since they exceed the 1 MB limit of the Data API', async () => {
    const { dependencies, aurora } = fakeDependencies(fakeAurora(someRows));

    await copyAuroraToNeon(['--apply'], dependencies);

    expect(aurora.statements).toHaveLength(TABLES.length);
    for (const statement of aurora.statements) {
      expect(statement).toContain("to_jsonb(source) - 'embedding' - 'embedding_model'");
    }
  });

  it('reads a long table page by page, and copies every row once', async () => {
    const { dependencies, aurora, neon } = fakeDependencies(fakeAurora({ businesses: 450 }));

    await copyAuroraToNeon(['--apply'], dependencies);

    expect(aurora.statements.filter((statement) => statement.includes(' FROM businesses'))).toHaveLength(3);
    const ids = (JSON.parse(neon.inserts[0]?.rows ?? '[]') as { id: string }[]).map((row) => row.id);
    expect(new Set(ids).size).toBe(450);
    expect(ids).toHaveLength(450);
  });

  it('does not insert into a table without rows', async () => {
    const { dependencies, neon } = fakeDependencies(fakeAurora({ businesses: 2 }));

    await copyAuroraToNeon(['--apply'], dependencies);

    expect(neon.inserts.map((insert) => insert.table)).toEqual(['businesses']);
  });
});

describe('copyAuroraToNeon: refusals and failures', () => {
  it.each([[[]], [['--apply']]])('refuses a Neon that already has rows, with the arguments %j', async (args) => {
    const { dependencies, aurora, neon, errors } = fakeDependencies(fakeAurora(someRows), fakeNeon({ catalog_imports: 4 }));

    expect(await copyAuroraToNeon(args, dependencies)).toBe(1);

    expect(errors).toEqual(['Refused: Neon already has 4 rows in catalog_imports. Nothing was written.']);
    expect(aurora.statements).toEqual([]);
    expect(neon.state.transactions).toBe(0);
  });

  it('rolls back and prints only the name of an error while writing, since it can quote a value', async () => {
    const { dependencies, neon, errors, all } = fakeDependencies(fakeAurora(someRows), fakeNeon({}, 'products'));

    expect(await copyAuroraToNeon(['--apply'], dependencies)).toBe(1);

    expect(neon.state).toEqual({ transactions: 1, committed: 0 });
    expect(errors).toEqual(['The copy failed and was rolled back. Nothing was written. (Error)']);
    expect(all()).not.toContain('Panadería');
  });

  it('prints why Aurora cannot be read, for example while it resumes', async () => {
    const { dependencies, errors } = fakeDependencies();
    dependencies.connectToAurora = async () => async () => {
      throw new Error('The Aurora DB instance is resuming after being auto-paused');
    };

    expect(await copyAuroraToNeon(['--apply'], dependencies)).toBe(1);

    expect(errors).toEqual(['The Aurora DB instance is resuming after being auto-paused']);
  });

  it('prints no row in any case', async () => {
    const { dependencies, all } = fakeDependencies(fakeAurora(someRows));

    await copyAuroraToNeon(['--apply'], dependencies);

    expect(all()).not.toContain('Panadería');
    expect(all()).not.toContain('businesses-1');
  });
});
