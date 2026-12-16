import { describe, expect, it, vi } from 'vitest';
import { ASSISTANT_TOOLS, runTool, type ToolDependencies } from '../../src/assistant/assistantTools.ts';
import { createReferences, type References } from '../../src/assistant/references.ts';
import type { BusinessDetail, ListedBusiness } from '../../src/repositories/assistantRepository.ts';
import type { BusinessMatch, ProductMatch } from '../../src/repositories/hybridSearchRepository.ts';

// directory-assistant spec, "Assistant tools", "Tool search_businesses", "Tool search_products", and "Tool
// get_business"; add-directory-assistant design D-12 and D-17. Every business and product here is invented.

// Monday 2026-12-07, 12:30 in Colombia, whatever the zone of the machine that runs the tests.
const NOW = new Date('2026-12-07T17:30:00Z');
const TODAY = '2026-12-07';
const EMBEDDING = [0.1, 0.2];

const OPEN_HOURS = JSON.stringify([{ dayOfWeek: 1, opens: '08:00', closes: '18:00' }]);
const EVENING_HOURS = JSON.stringify([{ dayOfWeek: 1, opens: '17:00', closes: '23:00' }]);

const OPEN = { kind: 'open', closesAt: '18:00' };
const CLOSED = { kind: 'closed', nextOpening: { day: 'today', time: '17:00' } };
const CLOSED_TODAY = { kind: 'closedToday', nextOpening: { day: 1, time: '08:00' } };

function business(id: string, changes: Partial<BusinessMatch> = {}): BusinessMatch {
  return {
    id,
    name: `Negocio ${id}`,
    category: 'Comida',
    locationSummary: 'Local 3',
    hasPhysicalStore: true,
    description: 'Una descripción.',
    openingHours: OPEN_HOURS,
    closedOn: null,
    ...changes,
  };
}

function listed(id: string, createdAt: string, changes: Partial<BusinessMatch> = {}): ListedBusiness {
  return { ...business(id, changes), createdAt: new Date(createdAt) };
}

function product(id: string, changes: Partial<ProductMatch> = {}): ProductMatch {
  return {
    id,
    category: 'Pizzas',
    name: `Producto ${id}`,
    variant: 'Mediana',
    description: 'Con piña.',
    price: 32000,
    priceNote: null,
    currency: 'COP',
    business: {
      id: 'a',
      name: 'Negocio a',
      category: 'Comida',
      locationSummary: 'Local 3',
      hasPhysicalStore: true,
      description: null,
    },
    ...changes,
  };
}

interface Rows {
  searched?: BusinessMatch[];
  listed?: ListedBusiness[];
  products?: ProductMatch[];
  found?: BusinessDetail | null;
}

function setUp(rows: Rows = {}) {
  const dependencies = {
    embed: vi.fn<ToolDependencies['embed']>(async () => [EMBEDDING]),
    searchBusinesses: vi.fn<ToolDependencies['searchBusinesses']>(async () => rows.searched ?? []),
    listBusinesses: vi.fn<ToolDependencies['listBusinesses']>(async () => rows.listed ?? []),
    searchProducts: vi.fn<ToolDependencies['searchProducts']>(async () => rows.products ?? []),
    findBusiness: vi.fn<ToolDependencies['findBusiness']>(async () => rows.found ?? null),
    now: () => NOW,
  };
  const references: References = createReferences();

  /** Runs a tool, and reads the JSON it answers with. */
  async function call(name: string, input: unknown) {
    const { content, isError } = await runTool({ name, input }, references, dependencies);
    return { isError, result: JSON.parse(content) as unknown };
  }
  return { dependencies, references, call };
}

function expectNothingRan({ now: _now, ...dependencies }: ReturnType<typeof setUp>['dependencies']): void {
  for (const [name, dependency] of Object.entries(dependencies)) {
    expect(dependency, name).not.toHaveBeenCalled();
  }
}

describe('the tools sent to the model', () => {
  it('are exactly three strict tools, always in the same order', () => {
    expect(ASSISTANT_TOOLS.map((tool) => [tool.name, tool.strict])).toEqual([
      ['search_businesses', true],
      ['search_products', true],
      ['get_business', true],
    ]);
  });

  it('take their fields only, and require only the ones without a default', () => {
    const shapes = ASSISTANT_TOOLS.map(({ input_schema: schema }) => ({
      type: schema.type,
      fields: Object.keys(schema.properties ?? {}),
      required: schema.required ?? [],
      additionalProperties: schema.additionalProperties,
    }));

    expect(shapes).toEqual([
      { type: 'object', fields: ['query', 'category', 'openNow'], required: [], additionalProperties: false },
      { type: 'object', fields: ['query', 'order'], required: ['query'], additionalProperties: false },
      { type: 'object', fields: ['business'], required: ['business'], additionalProperties: false },
    ]);
  });

  it('declare no limit that a strict tool rejects (design D-12)', () => {
    expect(JSON.stringify(ASSISTANT_TOOLS)).not.toMatch(/"(minLength|maxLength|minimum|maximum|pattern|\$schema)"/);
  });

  it('describe every tool and every field', () => {
    for (const tool of ASSISTANT_TOOLS) {
      expect(tool.description, tool.name).toMatch(/\w/);
      for (const [field, schema] of Object.entries(tool.input_schema.properties ?? {})) {
        expect(schema, `${tool.name}.${field}`).toHaveProperty('description');
      }
    }
  });
});

describe('an invalid input', () => {
  it.each<[string, string, unknown]>([
    ['an extra field', 'search_businesses', { query: 'pizza', limit: 100 }],
    ['an openNow of another type', 'search_businesses', { openNow: 'yes' }],
    ['a category of another type', 'search_businesses', { category: 3 }],
    ['an empty query', 'search_businesses', { query: '' }],
    ['a query of spaces', 'search_businesses', { query: '   ' }],
    ['a query of 101 characters', 'search_businesses', { query: 'a'.repeat(101) }],
    ['no query', 'search_products', {}],
    ['an empty query', 'search_products', { query: '' }],
    ['a query of 101 characters', 'search_products', { query: 'a'.repeat(101) }],
    ['an unknown order', 'search_products', { query: 'pizza', order: 'name' }],
    ['an extra field', 'search_products', { query: 'pizza', business: 'B1' }],
    ['no business', 'get_business', {}],
    ['a business of another type', 'get_business', { business: 1 }],
    ['an extra field', 'get_business', { business: 'B1', id: 'a' }],
    ['no object', 'get_business', null],
    ['an unknown tool', 'delete_business', { business: 'B1' }],
  ])('with %s, %s gives an error result and runs nothing', async (_case, name, input) => {
    const { call, dependencies, references } = setUp();
    references.forBusiness('a');

    const { isError, result } = await call(name, input);

    expect(isError).toBe(true);
    expect(result).toEqual({ error: expect.stringMatching(/\w/) });
    expectNothingRan(dependencies);
  });

  it('is not one with a query of 100 characters, spaces around it aside', async () => {
    const { call, dependencies } = setUp();

    expect((await call('search_products', { query: ` ${'a'.repeat(100)} ` })).isError).toBe(false);
    expect(dependencies.embed).toHaveBeenCalledWith(['a'.repeat(100)], 'query');
  });
});

describe('search_businesses', () => {
  it('searches by text with the embedding of the query, most related first', async () => {
    const { call, dependencies } = setUp({ searched: [business('b'), business('a', { category: 'Cafetería' })] });

    const { isError, result } = await call('search_businesses', { query: 'comida rápida' });

    expect(isError).toBe(false);
    expect(dependencies.embed).toHaveBeenCalledExactlyOnceWith(['comida rápida'], 'query');
    expect(dependencies.searchBusinesses).toHaveBeenCalledExactlyOnceWith({
      text: 'comida rápida',
      embedding: EMBEDDING,
      category: '',
    });
    expect(dependencies.listBusinesses).not.toHaveBeenCalled();
    // Exactly these fields: no id, hours, closing date, or private field.
    expect(result).toEqual({
      total: 2,
      businesses: [
        {
          reference: 'B1',
          name: 'Negocio b',
          category: 'Comida',
          locationSummary: 'Local 3',
          hasPhysicalStore: true,
          status: OPEN,
        },
        {
          reference: 'B2',
          name: 'Negocio a',
          category: 'Cafetería',
          locationSummary: 'Local 3',
          hasPhysicalStore: true,
          status: OPEN,
        },
      ],
    });
  });

  it('searches by text within a category', async () => {
    const { call, dependencies } = setUp();

    await call('search_businesses', { query: 'corte', category: 'barberia' });

    expect(dependencies.searchBusinesses).toHaveBeenCalledExactlyOnceWith({
      text: 'corte',
      embedding: EMBEDDING,
      category: 'barberia',
    });
  });

  it('lists a category without text in "Business order", and embeds nothing', async () => {
    const { call, dependencies } = setUp({
      listed: [
        listed('old', '2026-10-01T00:00:00Z'),
        listed('n', '2026-11-01T00:00:00Z', { name: 'Ñandú' }),
        listed('z', '2026-11-01T00:00:00Z', { name: 'Nube' }),
      ],
    });

    const { result } = await call('search_businesses', { category: 'barberia' });

    expect(dependencies.listBusinesses).toHaveBeenCalledExactlyOnceWith('barberia');
    expect(dependencies.embed).not.toHaveBeenCalled();
    expect(dependencies.searchBusinesses).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      total: 3,
      businesses: [{ name: 'Nube' }, { name: 'Ñandú' }, { name: 'Negocio old' }],
    });
  });

  it('lists every business with no input', async () => {
    const { call, dependencies } = setUp({ listed: [listed('a', '2026-10-01T00:00:00Z')] });

    expect((await call('search_businesses', {})).result).toMatchObject({ total: 1 });
    expect(dependencies.listBusinesses).toHaveBeenCalledExactlyOnceWith('');
  });

  it('gives the status of each business now, in Colombia', async () => {
    const { call } = setUp({
      searched: [
        business('open'),
        business('closed', { openingHours: EVENING_HOURS }),
        business('closedToday', { closedOn: TODAY }),
        business('reopened', { closedOn: '2026-12-06' }),
        business('noHours', { openingHours: null }),
        business('invalidHours', { openingHours: 'not json' }),
      ],
    });

    const { result } = await call('search_businesses', { query: 'comida' });

    expect((result as { businesses: { status: unknown }[] }).businesses.map(({ status }) => status)).toEqual([
      OPEN,
      CLOSED,
      CLOSED_TODAY,
      OPEN,
      { kind: 'none' },
      { kind: 'none' },
    ]);
  });

  it('returns only the businesses open now, and counts only them', async () => {
    const { call, references } = setUp({
      searched: [
        business('closed', { openingHours: EVENING_HOURS }),
        business('open'),
        business('closedToday', { closedOn: TODAY }),
        business('noHours', { openingHours: null }),
      ],
    });

    const { result } = await call('search_businesses', { query: 'comida', openNow: true });

    expect(result).toMatchObject({ total: 1, businesses: [{ reference: 'B1', name: 'Negocio open', status: OPEN }] });
    // A business that is not returned gets no reference, so it can't be cited.
    expect(references.resolve('B2')).toBeUndefined();
  });

  it('returns the closed ones too when openNow is false', async () => {
    const { call } = setUp({ searched: [business('closed', { openingHours: EVENING_HOURS })] });

    expect((await call('search_businesses', { query: 'comida', openNow: false })).result).toMatchObject({ total: 1 });
  });

  it('returns the first 10 with the total', async () => {
    const { call, references } = setUp({ searched: Array.from({ length: 12 }, (_, index) => business(`${index + 1}`)) });

    const { result } = await call('search_businesses', { query: 'comida' });

    const { total, businesses } = result as { total: number; businesses: { name: string }[] };
    expect(total).toBe(12);
    expect(businesses).toHaveLength(10);
    expect(businesses.at(-1)?.name).toBe('Negocio 10');
    expect(references.resolve('B11')).toBeUndefined();
  });

  it('names a business as it was already named in the run', async () => {
    const { call, references } = setUp({ searched: [business('new'), business('known')] });
    references.forBusiness('known');

    const { result } = await call('search_businesses', { query: 'comida' });

    expect(result).toMatchObject({ businesses: [{ reference: 'B2' }, { reference: 'B1' }] });
  });

  it('says so when nothing is found', async () => {
    const { call } = setUp();

    expect(await call('search_businesses', { query: 'aviones' })).toEqual({
      isError: false,
      result: { total: 0, businesses: [] },
    });
  });
});

describe('search_products', () => {
  it('searches by relevance, unless told otherwise', async () => {
    const { call, dependencies } = setUp({ products: [product('x')] });

    const { isError, result } = await call('search_products', { query: 'pizza hawaiana' });

    expect(isError).toBe(false);
    expect(dependencies.embed).toHaveBeenCalledExactlyOnceWith(['pizza hawaiana'], 'query');
    expect(dependencies.searchProducts).toHaveBeenCalledExactlyOnceWith({
      text: 'pizza hawaiana',
      embedding: EMBEDDING,
      order: 'relevance',
    });
    expect(result).toEqual({
      products: [
        {
          reference: 'P1',
          category: 'Pizzas',
          name: 'Producto x',
          variant: 'Mediana',
          description: 'Con piña.',
          price: 32000,
          priceNote: null,
          currency: 'COP',
          business: { reference: 'B1', name: 'Negocio a' },
        },
      ],
    });
  });

  it('keeps the order of the search by price, with prices in two currencies', async () => {
    const { call, dependencies } = setUp({
      products: [
        product('cheap', { price: 8000 }),
        product('dear', { price: 20000 }),
        product('euros', { price: 5, currency: 'EUR' }),
      ],
    });

    const { result } = await call('search_products', { query: 'corte de barba', order: 'price' });

    expect(dependencies.searchProducts).toHaveBeenCalledExactlyOnceWith({
      text: 'corte de barba',
      embedding: EMBEDDING,
      order: 'price',
    });
    expect(result).toMatchObject({
      products: [
        { reference: 'P1', price: 8000, currency: 'COP' },
        { reference: 'P2', price: 20000, currency: 'COP' },
        { reference: 'P3', price: 5, currency: 'EUR' },
      ],
    });
  });

  it('returns the first 10', async () => {
    const { call, references } = setUp({ products: Array.from({ length: 12 }, (_, index) => product(`${index + 1}`)) });

    const { result } = await call('search_products', { query: 'pizza' });

    expect((result as { products: unknown[] }).products).toHaveLength(10);
    expect(references.resolve('P11')).toBeUndefined();
  });
});

describe('get_business', () => {
  const detail: BusinessDetail = { ...business('a', { description: '  Pizza en horno de leña.  ' }), hasCatalog: true };

  it('reads one business by its reference', async () => {
    const { call, dependencies, references } = setUp({ found: detail });
    references.forBusiness('a');

    const { isError, result } = await call('get_business', { business: 'B1' });

    expect(isError).toBe(false);
    expect(dependencies.findBusiness).toHaveBeenCalledExactlyOnceWith('a');
    expect(result).toEqual({
      reference: 'B1',
      name: 'Negocio a',
      category: 'Comida',
      description: 'Pizza en horno de leña.',
      locationSummary: 'Local 3',
      hasPhysicalStore: true,
      hasCatalog: true,
      openingHours: [{ dayOfWeek: 1, opens: '08:00', closes: '18:00' }],
      status: OPEN,
    });
  });

  it('gives no hours and no status to a business without valid hours', async () => {
    const { call, references } = setUp({ found: { ...detail, openingHours: null } });
    references.forBusiness('a');

    expect((await call('get_business', { business: 'B1' })).result).toMatchObject({
      openingHours: [],
      status: { kind: 'none' },
    });
  });

  it("reads a product's business by the product's reference", async () => {
    const { call, dependencies, references } = setUp({ found: detail });
    references.forProduct(product('x'));

    expect((await call('get_business', { business: 'P1' })).result).toMatchObject({ reference: 'B1' });
    expect(dependencies.findBusiness).toHaveBeenCalledExactlyOnceWith('a');
  });

  it.each(['B9', 'P1', 'a', 'Negocio a', ''])('reads nothing for the unknown reference "%s"', async (reference) => {
    const { call, dependencies, references } = setUp({ found: detail });
    references.forBusiness('a');

    expect(await call('get_business', { business: reference })).toEqual({
      isError: true,
      result: { error: 'Business not found' },
    });
    expectNothingRan(dependencies);
  });

  it('says that a business that is no longer active was not found', async () => {
    const { call, references } = setUp({ found: null });
    references.forBusiness('a');

    expect(await call('get_business', { business: 'B1' })).toEqual({
      isError: true,
      result: { error: 'Business not found' },
    });
  });
});

describe('a failed dependency', () => {
  it('is left to the run, not told to the model', async () => {
    const { call, dependencies } = setUp();
    dependencies.embed.mockRejectedValue(new Error('provider message'));

    await expect(call('search_businesses', { query: 'pizza' })).rejects.toThrow('provider message');
  });
});
