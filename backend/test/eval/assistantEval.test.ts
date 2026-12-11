import { describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT } from '../../src/assistant/assistantPrompt.ts';
import { validateOpeningHoursForWriting } from '../../src/domain/openingHours.ts';
import { openStatus } from '../../src/domain/openStatus.ts';
import { clockAt, DIRECTORY_TIME_ZONE } from '../../src/domain/timeZone.ts';
import {
  createEvalSearch,
  embeddedRows,
  estimateCost,
  EVAL_NOW,
  findLimits,
  loadEvalCases,
  loadEvalDirectory,
  rankRows,
  scoreCase,
  toolLabel,
  type EvalBusiness,
  type EvalProduct,
} from '../../src/eval/assistantEval.ts';
import { MIN_SIMILARITY } from '../../src/search/searchSettings.ts';

// add-directory-assistant design D-32. The script that calls Claude and Voyage AI is not tested here, and `pnpm -r
// test` never runs it.

/** An embedding whose cosine similarity with `[1, 0]` is the given one. */
const similarTo = (similarity: number) => [similarity, Math.sqrt(1 - similarity ** 2)];

const QUESTION = { text: 'pizza con piña', embedding: [1, 0] };

describe('rankRows', () => {
  const row = (id: string, text: string, similarity: number) => ({ id, text, embedding: similarTo(similarity) });

  it('orders by meaning, whatever the length of the embeddings, and leaves out what is below the minimum', () => {
    const rows = [
      row('below', 'Otra cosa', MIN_SIMILARITY - 0.01),
      row('near', 'Otra cosa', MIN_SIMILARITY + 0.01),
      { ...row('nearest', 'Otra cosa', 0.9), embedding: similarTo(0.9).map((value) => value * 7) },
    ];

    expect(rankRows(rows, QUESTION)).toEqual(['nearest', 'near']);
  });

  it('finds by words, ignoring accents, case, and common words, the row with more of them first', () => {
    const rows = [
      row('common', 'Arroz con pollo', 0),
      row('one', 'Jugo de PINA', 0),
      row('two', 'Pizza hawaiana\nCon piña', 0),
    ];

    expect(rankRows(rows, QUESTION)).toEqual(['two', 'one']);
  });

  it('adds up 1 / (60 + place) of both rankings', () => {
    const rows = [
      // Second by meaning and second by words: 2/62, more than 1/61.
      row('both', 'Pizza', 0.8),
      row('meaning', 'Otra cosa', 0.9),
      row('words', 'Pizza con piña', 0),
    ];

    expect(rankRows(rows, QUESTION)).toEqual(['both', 'meaning', 'words']);
  });

  it('keeps the first 50 of each ranking', () => {
    const rows = Array.from({ length: 60 }, (_value, index) => row(`row-${index}`, 'Otra cosa', 0.99 - index / 1000));

    expect(rankRows(rows, QUESTION)).toEqual(rows.slice(0, 50).map(({ id }) => id));
  });

  it('never finds by meaning a row with no embedding', () => {
    expect(rankRows([{ id: 'a', text: 'Otra cosa', embedding: [] }], QUESTION)).toEqual([]);
  });
});

describe('createEvalSearch', () => {
  const product = (id: string, changes: Partial<EvalProduct>): EvalProduct => ({
    id,
    category: 'Pizzas',
    name: 'Pizza',
    variant: null,
    description: null,
    price: null,
    priceNote: null,
    currency: 'COP',
    ...changes,
  });
  const business = (id: string, changes: Partial<EvalBusiness>): EvalBusiness => ({
    id,
    name: id,
    category: 'Comida',
    locationSummary: 'Local 1',
    hasPhysicalStore: true,
    description: null,
    openingHours: [],
    closedOn: null,
    products: [],
    ...changes,
  });
  const search = createEvalSearch(
    [
      business('a', {
        name: 'Pizza A',
        openingHours: [{ dayOfWeek: 1, opens: '08:00', closes: '18:00' }],
        products: [
          product('none', {}),
          product('dear', { price: 30000 }),
          product('euro', { price: 2, currency: 'EUR' }),
          product('cheap', { price: 10000 }),
        ],
      }),
      business('b', { name: 'Pizza B', category: 'Panadería' }),
    ],
    new Map(),
  );
  const input = { text: 'pizza', embedding: [1, 0] };

  it('finds the businesses, only those of a category when it is given', async () => {
    const ids = async (category: string) => (await search.searchBusinesses({ ...input, category })).map(({ id }) => id);

    expect(await ids('')).toEqual(['a', 'b']);
    expect(await ids(' panaderia ')).toEqual(['b']);
    expect((await search.listBusinesses('COMIDA')).map(({ id }) => id)).toEqual(['a']);
  });

  it('finds the products, and by price only those with one, in pesos first', async () => {
    const ids = async (order: 'relevance' | 'price') =>
      (await search.searchProducts({ ...input, order })).map(({ id }) => id);

    expect((await ids('relevance')).toSorted()).toEqual(['cheap', 'dear', 'euro', 'none']);
    expect(await ids('price')).toEqual(['cheap', 'dear', 'euro']);
  });

  it('gives a product with its business', async () => {
    const [found] = await search.searchProducts({ ...input, order: 'price' });

    expect(found).toMatchObject({ id: 'cheap', price: 10000, business: { id: 'a', name: 'Pizza A' } });
  });

  it('reads one business, and the rows of the cards', async () => {
    expect(await search.findBusiness('a')).toMatchObject({
      id: 'a',
      hasCatalog: true,
      openingHours: '[{"dayOfWeek":1,"opens":"08:00","closes":"18:00"}]',
    });
    expect(await search.findBusiness('other')).toBeNull();
    expect((await search.findCardRows(['b', 'other'])).map(({ id }) => id)).toEqual(['b']);
  });
});

describe('toolLabel', () => {
  it.each([
    ['get_business', { business: 'B1' }, 'get_business'],
    ['search_businesses', { query: 'pizza' }, 'search_businesses'],
    ['search_businesses', { openNow: true }, 'search_businesses:openNow'],
    ['search_products', { query: 'pizza', order: 'relevance' }, 'search_products'],
    ['search_products', { query: 'pizza', order: 'price' }, 'search_products:price'],
  ])('names %s with %j', (name, input, label) => {
    expect(toolLabel({ name, input })).toBe(label);
  });
});

describe('scoreCase', () => {
  const expected = {
    tools: [['get_business'], ['search_products:price', 'get_business']],
    cites: ['a'],
    mayCite: ['b'],
    text: '10:00|10 p',
  };
  const actual = { outcome: 'answer', tools: ['get_business'], cites: ['a'], text: 'Cierra a las 10 P. M.' } as const;

  it.each([
    ['the expected answer', {}],
    ['another of the tool sequences', { tools: ['search_products:price', 'get_business'] }],
    ['a business that may be cited', { cites: ['b', 'a'] }],
  ])('passes %s', (_case, changes) => {
    expect(scoreCase(expected, { ...actual, ...changes })).toEqual([]);
  });

  it.each([
    ['another outcome', { outcome: 'fallback' }],
    ['other tools', { tools: [] }],
    ['the tools in another order', { tools: ['get_business', 'search_products:price'] }],
    ['a missing business', { cites: ['b'] }],
    ['an unexpected business', { cites: ['a', 'c'] }],
    ['a text without what it must hold', { text: 'Cierra tarde.' }],
  ] as const)('fails %s, with one problem', (_case, changes) => {
    expect(scoreCase(expected, { ...actual, ...changes })).toHaveLength(1);
  });

  it('accepts any text when the case asks for none', () => {
    expect(scoreCase({ tools: [[]], cites: [] }, { outcome: 'answer', tools: [], cites: [], text: '' })).toEqual([]);
  });
});

describe('findLimits', () => {
  const rows = [
    { id: 'far', text: '', embedding: similarTo(0.2) },
    { id: 'related', text: '', embedding: similarTo(0.7) },
    { id: 'less', text: '', embedding: similarTo(0.6) },
    { id: 'other', text: '', embedding: similarTo(0.4) },
  ];

  it('gives the least similar related row, and the most similar of the others', () => {
    const limits = findLimits(rows, ['related', 'less'], [1, 0]);

    expect(limits.lowestRelated).toMatchObject({ id: 'less', similarity: expect.closeTo(0.6) as number });
    expect(limits.highestOther).toMatchObject({ id: 'other', similarity: expect.closeTo(0.4) as number });
  });

  it('gives no related row when none is expected', () => {
    expect(findLimits(rows, [], [1, 0])).toMatchObject({ lowestRelated: null, highestOther: { id: 'related' } });
  });
});

describe('estimateCost', () => {
  const million = { inputTokens: 1e6, outputTokens: 1e6, cacheReadTokens: 1e6, cacheWriteTokens: 1e6 };

  // Design, "Versions checked": input, output, cache reads, and cache writes.
  it('uses the prices of each model', () => {
    expect(estimateCost('sonnet', million)).toBeCloseTo(2 + 10 + 0.1 + 2.5);
    expect(estimateCost('haiku', million)).toBeCloseTo(0.1 + 0.5 + 0.01 + 0.125);
  });

  it('is the cost of those tokens', () => {
    const tokens = { inputTokens: 1000, outputTokens: 300, cacheReadTokens: 0, cacheWriteTokens: 0 };
    expect(estimateCost('sonnet', tokens)).toBeCloseTo(0.005);
  });
});

describe('the invented directory (backend/eval/assistant/directory.json)', () => {
  const directory = loadEvalDirectory();
  const rows = embeddedRows(directory);
  const statusOf = (id: string) => {
    const business = directory.find((candidate) => candidate.id === id);
    return business && openStatus(business.openingHours, business.closedOn, clockAt(EVAL_NOW, DIRECTORY_TIME_ZONE)).kind;
  };

  it('has about 20 businesses, and a different id for each business and product', () => {
    expect(directory.length).toBeGreaterThanOrEqual(20);
    expect(new Set(rows.map(({ id }) => id)).size).toBe(rows.length);
  });

  it('has one row to embed per business and per product, with its text', () => {
    const products = directory.flatMap((business) => business.products);

    expect(rows).toHaveLength(directory.length + products.length);
    expect(rows.every(({ text }) => text !== '')).toBe(true);
  });

  it.each(directory.map((business) => [business.name, business] as const))('"%s" has valid hours', (_name, business) => {
    if (business.openingHours.length > 0) {
      expect(validateOpeningHoursForWriting(business.openingHours)).toMatchObject({ valid: true });
    }
  });

  // The cases about hours rely on these, on Monday 2026-12-07 at 12:30 in Colombia.
  it.each([
    ['barberia-navaja-fina', 'open'],
    ['barberia-el-compas', 'closed'],
    ['barberia-don-ramiro', 'none'],
    ['arepas-dona-nubia', 'open'],
    ['parrilla-del-vecino', 'closed'],
    ['panaderia-trigo-dulce', 'open'],
    ['postres-luna-lila', 'closed'],
    ['veterinaria-huellitas', 'closed'],
    ['ferreteria-la-tuerca', 'closedToday'],
  ])('has %s as "%s" at the eval\'s time', (id, status) => {
    expect(statusOf(id)).toBe(status);
  });
});

describe('the cases (backend/eval/assistant/cases.json)', () => {
  const { assistant, retrieval } = loadEvalCases();
  const directory = loadEvalDirectory();
  const businessIds = directory.map(({ id }) => id);
  const rowIds = embeddedRows(directory).map(({ id }) => id);

  it('has about 22 cases for the assistant, with unique questions, and cases for the retrieval', () => {
    expect(assistant.length).toBeGreaterThanOrEqual(22);
    expect(new Set(assistant.map(({ question }) => question)).size).toBe(assistant.length);
    expect(retrieval.length).toBeGreaterThanOrEqual(8);
  });

  it('covers every kind of question', () => {
    expect([...new Set(assistant.map(({ kind }) => kind))].toSorted()).toEqual([
      'chained',
      'hours',
      'missing data',
      'off-topic',
      'price',
      'product',
    ]);
  });

  it.each(assistant.map((evalCase) => [evalCase.question, evalCase.expected] as const))(
    '"%s" expects known tools and businesses, and a text that can be checked',
    (question, { tools, cites, mayCite = [], text = '' }) => {
      const labels = ['search_businesses', 'search_businesses:openNow', 'search_products', 'search_products:price', 'get_business'];

      expect(question.length).toBeGreaterThanOrEqual(3);
      expect(tools.length).toBeGreaterThanOrEqual(1);
      expect(labels).toEqual(expect.arrayContaining(tools.flat()));
      expect(businessIds).toEqual(expect.arrayContaining([...cites, ...mayCite]));
      expect(() => new RegExp(text, 'isu')).not.toThrow();
    },
  );

  it.each(retrieval.map((evalCase) => [evalCase.question, evalCase.related] as const))(
    '"%s" expects known rows',
    (_question, related) => {
      expect(rowIds).toEqual(expect.arrayContaining(related));
    },
  );

  it('never asks what the instructions use as an example, which would inflate the score', () => {
    const prompt = SYSTEM_PROMPT.toLowerCase();

    for (const { question } of assistant) {
      expect(prompt).not.toContain(question.toLowerCase());
    }
  });
});
