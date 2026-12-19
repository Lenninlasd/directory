import { describe, expect, it } from 'vitest';
import type { Execute } from '../../src/db/database.ts';
import { searchBusinesses, searchProducts, toVectorText } from '../../src/repositories/hybridSearchRepository.ts';
import { BUSINESS_TEXT_FIELDS, PRODUCT_TEXT_FIELDS } from '../../src/search/embeddingText.ts';

// semantic-search spec, "Hybrid search" and "Missing or outdated embeddings"; add-directory-assistant design D-3 to
// D-5 and D-17. Every business and product here is invented.

interface RecordedCall {
  sql: string;
  parameters: Record<string, string>;
}

/** An `Execute` that records each call and always answers with the same records. */
function fakeExecute(records: Record<string, unknown>[] = []): { execute: Execute; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const execute: Execute = async (sql, parameters = {}) => {
    calls.push({ sql, parameters });
    return records;
  };
  return { execute, calls };
}

/** The SQL with its whitespace collapsed, so a test can look for a clause on one line. */
function flat(sql: string | undefined): string {
  return (sql ?? '').replace(/\s+/g, ' ').trim();
}

const EMBEDDING = [0.123456789, -0.5, 0];

async function businessesCall(input: { text?: string; category?: string } = {}): Promise<RecordedCall> {
  const { execute, calls } = fakeExecute();
  await searchBusinesses(execute, { text: 'comida rápida', embedding: EMBEDDING, ...input });
  expect(calls).toHaveLength(1);
  return { sql: flat(calls[0]?.sql), parameters: calls[0]?.parameters ?? {} };
}

async function productsCall(input: { text?: string; order?: 'relevance' | 'price' } = {}): Promise<RecordedCall> {
  const { execute, calls } = fakeExecute();
  await searchProducts(execute, { text: 'pizza hawaiana', embedding: EMBEDDING, ...input });
  expect(calls).toHaveLength(1);
  return { sql: flat(calls[0]?.sql), parameters: calls[0]?.parameters ?? {} };
}

/** The text between `name AS (` and the parenthesis that closes it. */
function cte(sql: string, name: string): string {
  const opening = `${name} AS (`;
  const start = sql.indexOf(opening);
  expect(start, `the statement has no CTE ${name}`).toBeGreaterThanOrEqual(0);
  let depth = 1;
  let end = start + opening.length;
  while (depth > 0 && end < sql.length) {
    depth += sql[end] === '(' ? 1 : sql[end] === ')' ? -1 : 0;
    end += 1;
  }
  return sql.slice(start + opening.length, end - 1).trim();
}

/** The main query, after the last CTE. */
function mainQuery(sql: string): string {
  return sql.slice(sql.lastIndexOf(') SELECT ') + 2);
}

describe('toVectorText', () => {
  it('writes the numbers rounded to 6 decimals as a pgvector text (design D-5)', () => {
    expect(toVectorText([0.123456789, -0.5, 0])).toBe('[0.123457,-0.500000,0.000000]');
  });

  it('never uses an exponent for a very small number', () => {
    expect(toVectorText([1e-9, 0.0000012])).toBe('[0.000000,0.000001]');
  });
});

describe.each([
  ['searchBusinesses', businessesCall, 'business', BUSINESS_TEXT_FIELDS],
  ['searchProducts', productsCall, 'product', PRODUCT_TEXT_FIELDS],
] as const)('%s: the hybrid statement', (_name, call, alias, fields) => {
  it('is one WITH statement (scenario "Both in one statement")', async () => {
    const { sql } = await call();

    expect(sql).toMatch(/^WITH /);
    expect(sql).not.toContain(';');
  });

  it('sends the embedding as text and casts it in SQL (design D-5)', async () => {
    const { sql, parameters } = await call();

    expect(parameters.embedding).toBe('[0.123457,-0.500000,0.000000]');
    expect(sql).toContain('CAST(:embedding AS vector)');
    expect(sql).not.toContain('0.123457');
  });

  it('selects no embedding (spec, "Embeddings stay in the database")', async () => {
    const { sql } = await call();

    expect(mainQuery(sql)).not.toMatch(/embedding/);
  });

  it('ranks by meaning only the rows of the current model that reach the minimum similarity (design D-3)', async () => {
    const { sql, parameters } = await call();

    const meaning = cte(sql, 'meaning');
    expect(meaning).toContain('searchable.embedding_model = :model');
    expect(meaning).toContain('searchable.embedding <=> question.embedding');
    expect(meaning).toContain('1 - compared.distance >= CAST(:minSimilarity AS double precision)');
    expect(meaning).toMatch(/row_number\(\) OVER \(ORDER BY compared\.distance, compared\.id\)/);
    expect(meaning).toMatch(/LIMIT 50$/);
    expect(parameters.model).toBe('voyage-4');
    expect(parameters.minSimilarity).toBe('0.4');
  });

  // Scenario "A new product before the command runs": nothing but the word ranking reads a row with no embedding.
  it('requires no embedding to find a row by words', async () => {
    const { sql } = await call();

    expect(cte(sql, 'words')).not.toMatch(/embedding|:model/);
    expect(cte(sql, 'searchable')).not.toMatch(/embedding (IS NOT NULL|<=>)|:model/);
  });

  it('reads the words of the embedded fields, without accents and in Spanish (design D-2, D-4)', async () => {
    const { sql } = await call();

    const columns = fields.map((field) => `${alias}.${field}`).join(', ');
    expect(cte(sql, 'searchable')).toContain(`to_tsvector('spanish', unaccent(concat_ws(' ', ${columns})))`);
  });

  it('joins the words of the text with OR, without stemming them twice (design D-4)', async () => {
    const { sql } = await call();

    const question = cte(sql, 'question');
    expect(question).toContain("unnest(tsvector_to_array(to_tsvector('spanish', unaccent(:text))))");
    expect(question).toContain("to_tsquery('simple', string_agg(quote_literal(lexeme), ' | '))");
    expect(sql).not.toMatch(/websearch_to_tsquery|plainto_tsquery/);
  });

  it('ranks by words the rows that match any of them (design D-3)', async () => {
    const { sql } = await call();

    const words = cte(sql, 'words');
    expect(words).toContain('searchable.document @@ question.word_query');
    expect(words).toContain('ts_rank_cd(searchable.document, question.word_query) DESC');
    expect(words).toMatch(/LIMIT 50$/);
  });

  it('merges both rankings with reciprocal rank fusion (design D-3)', async () => {
    const { sql } = await call();

    const merged = cte(sql, 'merged');
    expect(merged).toContain('meaning FULL OUTER JOIN words ON words.id = meaning.id');
    expect(merged).toContain('COALESCE(1.0 / (60 + meaning.place), 0) + COALESCE(1.0 / (60 + words.place), 0)');
    expect(mainQuery(sql)).toContain('merged.score DESC');
  });

  it('adds no limit of its own to the merged list', async () => {
    const { sql } = await call();

    expect(sql.match(/LIMIT \d+/g)).toEqual(['LIMIT 50', 'LIMIT 50']);
  });

  it('sends the text only as a parameter, in the same statement for every input', async () => {
    const injection = "pizza'); DROP TABLE businesses; --";

    const usual = await call();
    const hostile = await call({ text: injection });

    expect(hostile.parameters.text).toBe(injection);
    expect(hostile.sql).toBe(usual.sql);
    expect(hostile.sql).not.toContain('DROP TABLE');
  });
});

describe('searchBusinesses', () => {
  it('reads only active businesses (scenario "Only public, active data")', async () => {
    const { sql } = await businessesCall();

    expect(cte(sql, 'searchable')).toContain('FROM businesses AS business WHERE business.is_active = true');
  });

  it('compares the category without accents, case, or surrounding spaces (directory spec, "Category filter")', async () => {
    const { sql, parameters } = await businessesCall({ category: 'barberia' });

    expect(cte(sql, 'searchable')).toContain(
      "AND (:category = '' OR lower(unaccent(btrim(business.category))) = lower(unaccent(btrim(:category))))",
    );
    expect(parameters.category).toBe('barberia');
  });

  it('uses the same statement with no category, which then filters nothing', async () => {
    const withCategory = await businessesCall({ category: 'Barbería' });
    const without = await businessesCall();
    const blank = await businessesCall({ category: '  ' });

    expect(without.sql).toBe(withCategory.sql);
    expect(without.parameters.category).toBe('');
    expect(blank.parameters.category).toBe('');
  });

  it('selects exactly the fields the retrieval and the tool need', async () => {
    const { sql } = await businessesCall();

    const columns = [...mainQuery(sql).matchAll(/ AS (\w+)(?=,| FROM)/g)].map((match) => match[1]);
    expect(columns).toEqual([
      'id',
      'name',
      'category',
      'location_summary',
      'has_physical_store',
      'description',
      'opening_hours',
      'closed_on',
    ]);
  });

  it('returns the rows in the order of the database', async () => {
    const { execute } = fakeExecute([
      {
        id: 'b-2',
        name: 'Asados Don Lucho',
        category: 'Restaurante',
        location_summary: 'Local 4',
        has_physical_store: true,
        description: 'Carnes a la parrilla.',
        opening_hours: '[{"day":"monday","opens":"08:00","closes":"18:00"}]',
        closed_on: '2026-12-07',
      },
      {
        id: 'b-1',
        name: 'Arepas La Vecina',
        category: 'Restaurante',
        location_summary: 'Domicilios',
        has_physical_store: false,
        description: null,
        opening_hours: null,
        closed_on: null,
      },
    ]);

    expect(await searchBusinesses(execute, { text: 'comida', embedding: EMBEDDING })).toEqual([
      {
        id: 'b-2',
        name: 'Asados Don Lucho',
        category: 'Restaurante',
        locationSummary: 'Local 4',
        hasPhysicalStore: true,
        description: 'Carnes a la parrilla.',
        openingHours: '[{"day":"monday","opens":"08:00","closes":"18:00"}]',
        closedOn: '2026-12-07',
      },
      {
        id: 'b-1',
        name: 'Arepas La Vecina',
        category: 'Restaurante',
        locationSummary: 'Domicilios',
        hasPhysicalStore: false,
        description: null,
        openingHours: null,
        closedOn: null,
      },
    ]);
  });

  it('returns an empty list when nothing is related (scenario "Nothing related")', async () => {
    const { execute } = fakeExecute([]);

    expect(await searchBusinesses(execute, { text: 'xyz', embedding: EMBEDDING })).toEqual([]);
  });

  it('refuses a record with an unexpected value', async () => {
    const { execute } = fakeExecute([{ id: 'b-1', name: null }]);

    await expect(searchBusinesses(execute, { text: 'x', embedding: EMBEDDING })).rejects.toThrow(/name/);
  });
});

describe('searchProducts', () => {
  it('reads only products of active businesses (scenario "Only public, active data")', async () => {
    const { sql } = await productsCall();

    expect(cte(sql, 'searchable')).toContain(
      'FROM products AS product JOIN businesses AS business ON business.id = product.business_id WHERE business.is_active = true',
    );
    // Drafts and discarded imports live in their own tables.
    expect(sql).not.toMatch(/catalog_import/);
  });

  it('orders by relevance unless asked otherwise', async () => {
    const { parameters } = await productsCall();

    expect(parameters.order).toBe('relevance');
  });

  // directory-assistant spec, "Tool search_products": scenarios "The cheapest" and "Two currencies".
  it('with order "price", leaves out products with no price and orders COP first, then by price (design D-17)', async () => {
    const { sql, parameters } = await productsCall({ order: 'price' });

    const main = mainQuery(sql);
    expect(parameters.order).toBe('price');
    expect(main).toContain("WHERE :order <> 'price' OR product.price IS NOT NULL");
    expect(main).toMatch(
      new RegExp(
        [
          "ORDER BY CASE WHEN :order = 'price' THEN \\(product\\.currency = 'COP'\\) END DESC",
          "CASE WHEN :order = 'price' THEN product\\.price END",
          "CASE WHEN :order = 'price' THEN product\\.name END",
          'merged\\.score DESC',
          'product\\.id$',
        ].join(', '),
      ),
    );
  });

  it('uses the same statement for both orders', async () => {
    expect((await productsCall({ order: 'price' })).sql).toBe((await productsCall({ order: 'relevance' })).sql);
  });

  // Task 3.2 shows a business found only through a product, so the row carries what the context holds about it.
  it('returns each product with its business, the price as a number', async () => {
    const business = {
      business_id: 'b-1',
      business_name: 'Pizzería Roma',
      business_category: 'Restaurante',
      business_location_summary: 'Local 2',
      business_has_physical_store: true,
      business_description: null,
    };
    const { execute } = fakeExecute([
      {
        id: 'p-1',
        category: 'Pizzas',
        name: 'Pizza hawaiana',
        variant: 'Mediana',
        description: null,
        price: '32000.00',
        price_note: null,
        currency: 'COP',
        ...business,
      },
      {
        id: 'p-2',
        category: null,
        name: 'Pizza del día',
        variant: null,
        description: 'Pregunta por el sabor.',
        price: null,
        price_note: 'Según el sabor',
        currency: 'COP',
        ...business,
      },
    ]);

    const expectedBusiness = {
      id: 'b-1',
      name: 'Pizzería Roma',
      category: 'Restaurante',
      locationSummary: 'Local 2',
      hasPhysicalStore: true,
      description: null,
    };
    expect(await searchProducts(execute, { text: 'pizza', embedding: EMBEDDING })).toEqual([
      {
        id: 'p-1',
        category: 'Pizzas',
        name: 'Pizza hawaiana',
        variant: 'Mediana',
        description: null,
        price: 32000,
        priceNote: null,
        currency: 'COP',
        business: expectedBusiness,
      },
      {
        id: 'p-2',
        category: null,
        name: 'Pizza del día',
        variant: null,
        description: 'Pregunta por el sabor.',
        price: null,
        priceNote: 'Según el sabor',
        currency: 'COP',
        business: expectedBusiness,
      },
    ]);
  });

  it('returns an empty list when nothing is related', async () => {
    const { execute } = fakeExecute([]);

    expect(await searchProducts(execute, { text: 'xyz', embedding: EMBEDDING })).toEqual([]);
  });
});
