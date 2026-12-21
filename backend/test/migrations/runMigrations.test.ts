import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  countStatements,
  runMigrations,
  type ExecuteSql,
  type MigrationDatabase,
  type MigrationFile,
} from '../../src/migrations/runMigrations.ts';
import { PHOTO_NAME } from '../../src/domain/photoName.ts';
import { STORE_NAME_FORM, STORE_NAME_PERIODS } from '../../src/domain/storeName.ts';

/**
 * In-memory stand-in for the database: statements run inside a transaction
 * only take effect when the transaction commits.
 */
function fakeDatabase(options: { failOn?: string; alreadyApplied?: string[] } = {}) {
  const applied = new Set(options.alreadyApplied ?? []);
  const executed: string[] = [];
  const events: string[] = [];

  const run = (pending: { applied: string[]; executed: string[] } | null): ExecuteSql => async (sql, parameters) => {
    if (options.failOn !== undefined && sql === options.failOn) {
      throw new Error('syntax error');
    }
    if (/^SELECT name FROM schema_migrations/i.test(sql)) {
      return [...applied].map((name) => ({ name }));
    }
    if (/^INSERT INTO schema_migrations/i.test(sql)) {
      const name = parameters?.name;
      if (name === undefined) {
        throw new Error('missing name parameter');
      }
      if (pending) {
        pending.applied.push(name);
      } else {
        applied.add(name);
      }
      return [];
    }
    (pending ? pending.executed : executed).push(sql);
    return [];
  };

  const database: MigrationDatabase = {
    execute: run(null),
    async inTransaction(work) {
      const pending = { applied: [] as string[], executed: [] as string[] };
      events.push('begin');
      try {
        const result = await work(run(pending));
        pending.applied.forEach((name) => applied.add(name));
        executed.push(...pending.executed);
        events.push('commit');
        return result;
      } catch (error) {
        events.push('rollback');
        throw error;
      }
    },
  };

  return { database, applied, executed, events };
}

const createTable: MigrationFile = { name: '001_create_a.sql', sql: 'CREATE TABLE a (id INT);' };
const insertRow: MigrationFile = { name: '002_insert_a.sql', sql: "INSERT INTO a VALUES (1);" };
const createOther: MigrationFile = { name: '003_create_b.sql', sql: 'CREATE TABLE b (id INT);' };

describe('runMigrations', () => {
  it('creates the schema_migrations table if it is missing', async () => {
    const { database, executed } = fakeDatabase();

    await runMigrations(database, []);

    expect(executed[0]).toMatch(/^CREATE TABLE IF NOT EXISTS schema_migrations/);
  });

  it('applies files in name order and records each one', async () => {
    const { database, applied, executed } = fakeDatabase();

    const result = await runMigrations(database, [createOther, createTable, insertRow]);

    expect(result).toEqual(['001_create_a.sql', '002_insert_a.sql', '003_create_b.sql']);
    expect(executed.slice(1)).toEqual([createTable.sql, insertRow.sql, createOther.sql]);
    expect([...applied]).toEqual(['001_create_a.sql', '002_insert_a.sql', '003_create_b.sql']);
  });

  it('runs each file and its record in one transaction', async () => {
    const { database, events } = fakeDatabase();

    await runMigrations(database, [createTable, insertRow]);

    expect(events).toEqual(['begin', 'commit', 'begin', 'commit']);
  });

  it('skips files that were already applied', async () => {
    const { database, executed } = fakeDatabase({ alreadyApplied: ['001_create_a.sql'] });

    const result = await runMigrations(database, [createTable, insertRow]);

    expect(result).toEqual(['002_insert_a.sql']);
    expect(executed).not.toContain(createTable.sql);
  });

  it('is a no-op on a second run', async () => {
    const { database, events } = fakeDatabase();
    await runMigrations(database, [createTable, insertRow]);
    events.length = 0;

    const result = await runMigrations(database, [createTable, insertRow]);

    expect(result).toEqual([]);
    expect(events).toEqual([]);
  });

  it('rolls back a failing file, does not record it, and stops (spec 002 EC-4)', async () => {
    const { database, applied, executed, events } = fakeDatabase({ failOn: insertRow.sql });

    await expect(runMigrations(database, [createTable, insertRow, createOther])).rejects.toThrow(
      /002_insert_a\.sql/,
    );

    expect([...applied]).toEqual(['001_create_a.sql']);
    expect(executed).not.toContain(createOther.sql);
    expect(events).toEqual(['begin', 'commit', 'begin', 'rollback']);
  });

  it('rejects a file with more than one statement before running anything (plan 002, P-11)', async () => {
    const twoStatements: MigrationFile = { name: '002_two.sql', sql: 'CREATE TABLE x (id INT); DROP TABLE a;' };
    const { database, events } = fakeDatabase();

    await expect(runMigrations(database, [createTable, twoStatements])).rejects.toThrow(/002_two\.sql/);

    expect(events).toEqual([]);
  });
});

describe('countStatements', () => {
  it('counts a statement with or without a trailing semicolon', () => {
    expect(countStatements('SELECT 1')).toBe(1);
    expect(countStatements('SELECT 1;\n')).toBe(1);
  });

  it('counts two statements', () => {
    expect(countStatements('SELECT 1; SELECT 2;')).toBe(2);
  });

  it('ignores semicolons inside string literals, including escaped quotes', () => {
    expect(countStatements("INSERT INTO a VALUES ('Café; Bar', 'It''s; fine');")).toBe(1);
  });

  it('ignores semicolons inside comments', () => {
    expect(countStatements('-- first; second\nSELECT 1; /* a; b */')).toBe(1);
  });

  it('counts an empty file as zero statements', () => {
    expect(countStatements('  -- only a comment\n')).toBe(0);
  });
});

describe('migration files in backend/migrations', () => {
  const directory = join(import.meta.dirname, '../../migrations');
  const files = readdirSync(directory).filter((file) => file.endsWith('.sql'));

  it('exist', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)('%s holds exactly one statement', (file) => {
    expect(countStatements(readFileSync(join(directory, file), 'utf8'))).toBe(1);
  });

  // Data migrations share this folder, so two branches can pick the same number (design D-2).
  it('have unique three-digit number prefixes', () => {
    const numbers = files.map((file) => file.slice(0, 4));
    expect(numbers.every((prefix) => /^\d{3}_$/.test(prefix))).toBe(true);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('001_create_businesses.sql creates the businesses table', () => {
    const sql = readFileSync(join(directory, '001_create_businesses.sql'), 'utf8');
    expect(sql).toMatch(/^CREATE TABLE businesses \(/m);
  });

  it('002_add_business_hours_and_website.sql adds both nullable columns (design D-2)', () => {
    const sql = readFileSync(join(directory, '002_add_business_hours_and_website.sql'), 'utf8');
    expect(sql).toMatch(/^ALTER TABLE businesses\b/m);
    expect(sql).toMatch(/ADD COLUMN website_url TEXT NULL/);
    expect(sql).toMatch(/ADD COLUMN opening_hours JSONB NULL/);
  });

  it('003_add_business_public_fields.sql adds exactly the three nullable public columns (import-businesses design D-6)', () => {
    const sql = readFileSync(join(directory, '003_add_business_public_fields.sql'), 'utf8');
    expect(sql).toMatch(/^ALTER TABLE businesses\b/m);
    expect(sql.match(/ADD COLUMN \w+ [^,;]+/g)).toEqual([
      'ADD COLUMN maps_url TEXT NULL',
      'ADD COLUMN description TEXT NULL',
      'ADD COLUMN instagram_url TEXT NULL',
    ]);
  });

  it('004_add_business_private_fields.sql adds the nullable private columns with their constraints (import-businesses design D-7)', () => {
    const sql = readFileSync(join(directory, '004_add_business_private_fields.sql'), 'utf8');
    expect(sql).toMatch(/^ALTER TABLE businesses\b/m);
    const columns = sql
      .split('\n')
      .filter((line) => line.trimStart().startsWith('ADD COLUMN'))
      .map((line) => line.trim().replace(/[,;]$/, ''));
    expect(columns).toEqual([
      'ADD COLUMN google_place_id TEXT NULL UNIQUE',
      'ADD COLUMN latitude DOUBLE PRECISION NULL CHECK (latitude BETWEEN -90 AND 90)',
      'ADD COLUMN longitude DOUBLE PRECISION NULL CHECK (longitude BETWEEN -180 AND 180)',
      'ADD COLUMN coordinates_source TEXT NULL',
      "ADD COLUMN source_type TEXT NULL CHECK (source_type IN ('storefront', 'company', 'link', 'owner_published', 'private_group'))",
      'ADD COLUMN source_category TEXT NULL',
      'ADD COLUMN activity_score INTEGER NULL CHECK (activity_score BETWEEN 0 AND 100)',
      'ADD COLUMN activity_as_of DATE NULL',
      'ADD COLUMN last_verified_at DATE NULL',
      'ADD COLUMN consented_at DATE NULL',
      "ADD COLUMN consent_channel TEXT NULL CHECK (consent_channel IN ('whatsapp', 'in_person', 'phone_call', 'email'))",
      'ADD COLUMN admin_notes TEXT NULL',
      'ADD COLUMN imported_opening_hours JSONB NULL',
    ]);
  });

  // business-import spec, "Import record": the record holds no business values.
  it('005_create_business_imports.sql creates the import record table (import-businesses design D-2)', () => {
    const sql = readFileSync(join(directory, '005_create_business_imports.sql'), 'utf8');
    expect(sql).toMatch(/^CREATE TABLE business_imports \(/m);
    const columns = sql
      .split('\n')
      .slice(sql.split('\n').findIndex((line) => line.startsWith('CREATE TABLE')) + 1)
      .filter((line) => /^\s+\w/.test(line))
      .map((line) => line.trim().replace(/,$/, ''));
    expect(columns).toEqual([
      'id UUID PRIMARY KEY DEFAULT gen_random_uuid()',
      "file_sha256 TEXT NOT NULL CHECK (file_sha256 ~ '^[0-9a-f]{64}$')",
      'generated_at DATE NOT NULL',
      'added_count INTEGER NOT NULL',
      'changed_count INTEGER NOT NULL',
      'deactivated_count INTEGER NOT NULL',
      'reactivated_count INTEGER NOT NULL',
      'unchanged_count INTEGER NOT NULL',
      'applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP',
    ]);
    // The only text column accepts nothing but a SHA-256 in hex, so it cannot hold a name or a note.
    const textColumns = columns.filter((column) => / TEXT /.test(column));
    expect(textColumns).toEqual([expect.stringContaining("CHECK (file_sha256 ~ '^[0-9a-f]{64}$')")]);
  });

  /** The lines of a `CREATE TABLE` body: one per column or table constraint, without the trailing comma. */
  function tableBody(sql: string): string[] {
    const lines = sql.split('\n');
    return lines
      .slice(lines.findIndex((line) => line.startsWith('CREATE TABLE')) + 1)
      .filter((line) => /^\s+\w/.test(line))
      .map((line) => line.trim().replace(/,$/, ''));
  }

  // add-catalog-storage, infrastructure spec "Catalog storage": the record of each imported or promoted menu.
  it('006_create_catalog_imports.sql creates the catalog import record (add-catalog-storage design D-4, D-8 to D-10)', () => {
    const sql = readFileSync(join(directory, '006_create_catalog_imports.sql'), 'utf8');
    expect(sql).toMatch(/^CREATE TABLE catalog_imports \(/m);
    expect(tableBody(sql)).toEqual([
      'id UUID PRIMARY KEY DEFAULT gen_random_uuid()',
      'business_id UUID NOT NULL REFERENCES businesses (id)',
      "status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'discarded'))",
      "source_kind TEXT NOT NULL CHECK (source_kind IN ('pdf', 'image', 'text'))",
      "source_sha256 TEXT NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$')",
      'model TEXT NOT NULL',
      'prompt_version TEXT NOT NULL',
      "currency TEXT NOT NULL CHECK (currency IN ('COP', 'EUR'))",
      'revision INTEGER NOT NULL DEFAULT 0',
      "content_sha256 TEXT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$')",
      'promoted_from UUID NULL',
      'imported_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP',
      'published_at TIMESTAMPTZ NULL',
      // Scenario "A published import without its fingerprint".
      "CHECK (status <> 'published' OR content_sha256 IS NOT NULL)",
    ]);
    // Design D-9: a mistaken delete must never remove a catalog silently.
    expect(sql).not.toMatch(/ON DELETE/i);
    // Scenario "No menu file", and the products under review live in their own table (design D-1).
    expect(sql).not.toMatch(/\b(items|file|menu)\b\s+(TEXT|BYTEA|JSONB?)\b/i);
  });

  // Scenario "One open draft per business": the database refuses a second draft, whatever the code does.
  it('007_create_catalog_imports_open_draft_index.sql allows one open draft per business (add-catalog-storage design D-3)', () => {
    const sql = readFileSync(join(directory, '007_create_catalog_imports_open_draft_index.sql'), 'utf8');
    const statement = sql
      .split('\n')
      .filter((line) => !line.startsWith('--'))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    expect(statement).toBe(
      "CREATE UNIQUE INDEX catalog_imports_one_open_draft ON catalog_imports (business_id) WHERE status = 'draft';",
    );
  });

  // The staging table: the products under review, with the review columns that never reach `products`.
  it('008_create_catalog_import_items.sql creates the staging table (add-catalog-storage design D-4 to D-6, D-9)', () => {
    const sql = readFileSync(join(directory, '008_create_catalog_import_items.sql'), 'utf8');
    expect(sql).toMatch(/^CREATE TABLE catalog_import_items \(/m);
    expect(tableBody(sql)).toEqual([
      'id UUID PRIMARY KEY DEFAULT gen_random_uuid()',
      'import_id UUID NOT NULL REFERENCES catalog_imports (id)',
      'position INTEGER NOT NULL CHECK (position >= 0)',
      'category TEXT NULL',
      'name TEXT NOT NULL',
      'variant TEXT NULL',
      'price_text TEXT NULL',
      'price NUMERIC(12,2) NULL CHECK (price >= 0)',
      'price_note TEXT NULL',
      'description TEXT NULL',
      'excluded BOOLEAN NOT NULL DEFAULT false',
      'edited BOOLEAN NOT NULL DEFAULT false',
      // One product per position in an import (design D-6).
      'UNIQUE (import_id, position)',
      // Scenario "A price and a price note" (design D-5).
      'CHECK (price IS NULL OR price_note IS NULL)',
    ]);
    // Design D-9: deleting an import must never take its products with it silently.
    expect(sql).not.toMatch(/ON DELETE/i);
  });

  // The live catalog the public reads: no review columns (scenario "Review columns stay out of the live catalog").
  it('009_create_products.sql creates the live catalog (add-catalog-storage design D-4, D-5, D-7, D-9)', () => {
    const sql = readFileSync(join(directory, '009_create_products.sql'), 'utf8');
    expect(sql).toMatch(/^CREATE TABLE products \(/m);
    const body = tableBody(sql);
    expect(body).toEqual([
      'id UUID PRIMARY KEY DEFAULT gen_random_uuid()',
      'business_id UUID NOT NULL REFERENCES businesses (id)',
      'import_id UUID NOT NULL REFERENCES catalog_imports (id)',
      'position INTEGER NOT NULL',
      'category TEXT NULL',
      'name TEXT NOT NULL',
      'variant TEXT NULL',
      'price NUMERIC(12,2) NULL CHECK (price >= 0)',
      'price_note TEXT NULL',
      "currency TEXT NOT NULL CHECK (currency IN ('COP', 'EUR'))",
      'description TEXT NULL',
      // Scenario "A price and a price note" (design D-5).
      'CHECK (price IS NULL OR price_note IS NULL)',
    ]);
    expect(body.join('\n')).not.toMatch(/\b(price_text|excluded|edited)\b/);
    // Design D-7: publishing deletes and inserts in one statement, so no unique constraint on the position.
    expect(sql).not.toMatch(/\bUNIQUE\b/i);
    // Design D-9: a mistaken delete must never remove a published catalog silently.
    expect(sql).not.toMatch(/ON DELETE/i);
  });

  it('010_add_business_closed_on.sql adds exactly one nullable date column (add-store-open-status design D-1)', () => {
    const statement = readFileSync(join(directory, '010_add_business_closed_on.sql'), 'utf8')
      .split('\n')
      .filter((line) => !line.startsWith('--'))
      .join('\n');
    expect(statement).toMatch(/^ALTER TABLE businesses\b/m);
    expect(statement.match(/ADD COLUMN \w+ [^,;]+/g)).toEqual(['ADD COLUMN closed_on DATE NULL']);
    // A nullable column with no default, so the deployed backend keeps working (infrastructure spec, "Database migrations").
    expect(statement).not.toMatch(/\bDEFAULT\b/i);
  });

  /** A migration file without its comment lines, whitespace collapsed. */
  function statementOf(file: string): string {
    return readFileSync(join(directory, file), 'utf8')
      .split('\n')
      .filter((line) => !line.startsWith('--'))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // add-directory-assistant, design D-1: the semantic search's four migrations follow the open status's.
  it('011 to 014 are applied in order after 010_add_business_closed_on.sql (add-directory-assistant design D-1)', async () => {
    const migrations = files.map((name) => ({ name, sql: readFileSync(join(directory, name), 'utf8') }));
    const throughClosedOn = files.filter((name) => name <= '010_add_business_closed_on.sql');
    const { database } = fakeDatabase({ alreadyApplied: throughClosedOn });

    const applied = await runMigrations(database, migrations);

    expect(applied.slice(0, 4)).toEqual([
      '011_create_vector_extension.sql',
      '012_create_unaccent_extension.sql',
      '013_add_business_embedding.sql',
      '014_add_product_embedding.sql',
    ]);
  });

  it('011_create_vector_extension.sql only creates pgvector (add-directory-assistant design D-1)', () => {
    expect(statementOf('011_create_vector_extension.sql')).toBe('CREATE EXTENSION IF NOT EXISTS vector;');
  });

  it('012_create_unaccent_extension.sql only creates unaccent (add-directory-assistant design D-1)', () => {
    expect(statementOf('012_create_unaccent_extension.sql')).toBe('CREATE EXTENSION IF NOT EXISTS unaccent;');
  });

  // semantic-search spec, "Stored embeddings": an embedding and its model in the row, both empty until computed.
  it.each([
    ['013_add_business_embedding.sql', 'businesses'],
    ['014_add_product_embedding.sql', 'products'],
  ])('%s adds the two nullable embedding columns to %s (add-directory-assistant design D-1)', (file, table) => {
    expect(statementOf(file)).toBe(
      `ALTER TABLE ${table} ADD COLUMN embedding vector(1024) NULL, ADD COLUMN embedding_model TEXT NULL;`,
    );
  });

  it('015 and 016 are applied in order after 014_add_product_embedding.sql (add-product-photos design D-10)', async () => {
    const migrations = files.map((name) => ({ name, sql: readFileSync(join(directory, name), 'utf8') }));
    const throughEmbeddings = files.filter((name) => name <= '014_add_product_embedding.sql');
    const { database } = fakeDatabase({ alreadyApplied: throughEmbeddings });

    const applied = await runMigrations(database, migrations);

    expect(applied.slice(0, 2)).toEqual([
      '015_add_catalog_import_item_photo.sql',
      '016_add_product_photo.sql',
    ]);
  });

  // infrastructure spec, "Catalog storage": the photo name is empty or has the form of "Photo upload", the same
  // pattern as photoName.ts, so the database refuses what the code would refuse (add-product-photos design D-10).
  it.each([
    ['015_add_catalog_import_item_photo.sql', 'catalog_import_items'],
    ['016_add_product_photo.sql', 'products'],
  ])('%s adds one nullable photo column to %s, checked with the form of photoName.ts', (file, table) => {
    expect(statementOf(file)).toBe(
      `ALTER TABLE ${table} ADD COLUMN photo TEXT NULL CHECK (photo ~ '${PHOTO_NAME.source}');`,
    );
  });

  it('017 is applied after 016_add_product_photo.sql (add-store-slugs design D-1)', async () => {
    const migrations = files.map((name) => ({ name, sql: readFileSync(join(directory, name), 'utf8') }));
    const throughPhotos = files.filter((name) => name <= '016_add_product_photo.sql');
    const { database } = fakeDatabase({ alreadyApplied: throughPhotos });

    const applied = await runMigrations(database, migrations);

    expect(applied[0]).toBe('017_add_business_store_name.sql');
  });

  // business-catalog spec, "Store name": empty, or unique and of the stored form of storeName.ts, so the database
  // refuses what the code would refuse, a capital letter included (add-store-slugs design D-1). No default, so the
  // deployed backend keeps working (infrastructure spec, "Database migrations").
  it('017_add_business_store_name.sql adds one nullable, unique store name column, checked with storeName.ts', () => {
    expect(statementOf('017_add_business_store_name.sql')).toBe(
      'ALTER TABLE businesses ADD COLUMN store_name TEXT NULL UNIQUE ' +
        `CHECK (store_name ~ '${STORE_NAME_FORM.source}' AND store_name !~ '${STORE_NAME_PERIODS.source}');`,
    );
  });
});

describe('dev seed in backend/seeds', () => {
  const directory = join(import.meta.dirname, '../../seeds');

  it.each(readdirSync(directory).filter((file) => file.endsWith('.sql')))('%s holds exactly one statement', (file) => {
    expect(countStatements(readFileSync(join(directory, file), 'utf8'))).toBe(1);
  });

  // Sample data must never send a visitor of `dev` to a real site (playground/AGENTS.md, security).
  describe('dev_businesses.sql websites (design D-8)', () => {
    const urls = readFileSync(join(directory, 'dev_businesses.sql'), 'utf8').match(/https?:\/\/[^\s',)]+/g) ?? [];
    const secure = urls.filter((url) => url.startsWith('https://'));

    it('has https websites, all on example.com', () => {
      expect(secure.length).toBeGreaterThan(0);
      expect(secure.every((url) => new URL(url).hostname === 'example.com')).toBe(true);
    });

    it('has exactly one http website, to check that it is returned as null', () => {
      expect(urls.filter((url) => url.startsWith('http://'))).toEqual(['http://example.com/ferreteria']);
    });
  });
});
