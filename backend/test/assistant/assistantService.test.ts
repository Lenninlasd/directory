import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { ASSISTANT_PROMPT_VERSION } from '../../src/assistant/assistantPrompt.ts';
import { runAssistant, type AssistantDependencies, type AssistantEvent } from '../../src/assistant/assistantService.ts';
import type { BusinessRow } from '../../src/domain/business.ts';
import type { BusinessMatch, ProductMatch } from '../../src/repositories/hybridSearchRepository.ts';
import { EmbeddingFailed } from '../../src/search/voyageClient.ts';

// directory-assistant spec, "Assistant stream", "Assistant tools", "Grounded citations", "Run limits", "Retrieved
// cards when the assistant cannot answer", "Assistant failures", and "Assistant log line"; add-directory-assistant
// design D-10, D-11, D-16, and D-20. No test calls a model. Every business and product here is invented.

const ERROR: AssistantEvent = { type: 'error', error: 'assistant_unavailable' };

function match(id: string): BusinessMatch {
  return {
    id,
    name: `Negocio ${id}`,
    category: 'Comida',
    locationSummary: 'Local 3',
    hasPhysicalStore: true,
    description: null,
    openingHours: null,
    closedOn: null,
  };
}

function product(id: string, businessId: string): ProductMatch {
  return {
    id,
    category: 'Pizzas',
    name: 'Pizza hawaiana',
    variant: 'Personal',
    description: null,
    price: 18000,
    priceNote: null,
    currency: 'COP',
    business: match(businessId),
  };
}

function row(id: string): BusinessRow {
  return {
    ...match(id),
    whatsappNumber: null,
    createdAt: new Date('2026-10-01T12:00:00Z'),
    websiteUrl: null,
    mapsUrl: null,
    instagramUrl: null,
    hasCatalog: true,
  };
}

interface Found {
  businesses?: string[];
  products?: [id: string, businessId: string][];
}

/** What each call to the model uses: 1,000 input tokens in all. */
const USAGE = {
  input_tokens: 10,
  output_tokens: 40,
  cache_read_input_tokens: 900,
  cache_creation_input_tokens: 90,
} as Anthropic.Usage;

/** A model that writes these parts of text, and then stops for this reason. */
function modelWriting(deltas: string[], stopReason: Anthropic.StopReason = 'end_turn') {
  return vi.fn<AssistantDependencies['streamModel']>(async (_request, { onText }) => {
    deltas.forEach(onText);
    return { stop_reason: stopReason, usage: USAGE } as Anthropic.Message;
  });
}

type Call = [name: string, input: unknown];

/** What a round that calls these tools returns, with the thinking that must go back unchanged. */
function callContent(calls: Call[]) {
  return [
    { type: 'thinking', thinking: '', signature: 'signature' },
    ...calls.map(([name, input], index) => ({ type: 'tool_use', id: `call-${index + 1}`, name, input })),
  ];
}

/** A model that calls these tools, one list for each round, and then writes this text. */
function modelCalling(rounds: Call[][], text = 'Listo.', usage = USAGE) {
  const model = modelWriting([text]);
  for (const calls of rounds) {
    model.mockImplementationOnce(
      async () => ({ stop_reason: 'tool_use', content: callContent(calls), usage }) as Anthropic.Message,
    );
  }
  return model;
}

function setUp({ businesses = [], products = [] }: Found = {}, streamModel = modelWriting([])) {
  return {
    embed: vi.fn<AssistantDependencies['embed']>(async () => [[0.1, 0.2]]),
    searchBusinesses: vi.fn<AssistantDependencies['searchBusinesses']>(async () => businesses.map(match)),
    searchProducts: vi.fn<AssistantDependencies['searchProducts']>(async () =>
      products.map(([id, businessId]) => product(id, businessId)),
    ),
    listBusinesses: vi.fn<AssistantDependencies['listBusinesses']>(async () => []),
    findBusiness: vi.fn<AssistantDependencies['findBusiness']>(async (id) => ({ ...match(id), hasCatalog: false })),
    findCardRows: vi.fn<AssistantDependencies['findCardRows']>(async (ids) => ids.map(row)),
    streamModel,
    now: vi.fn<AssistantDependencies['now']>(() => new Date('2026-12-07T17:30:00Z')),
    isClosed: vi.fn<AssistantDependencies['isClosed']>(() => false),
    log: vi.fn<AssistantDependencies['log']>(),
  };
}

/** The same, with a model that fails. */
function setUpFailing(found: Found = {}, error = new Error('model failure')) {
  return setUp(
    found,
    vi.fn<AssistantDependencies['streamModel']>(async () => {
      throw error;
    }),
  );
}

/** Runs the assistant and returns the events it sent. */
async function run(dependencies: AssistantDependencies): Promise<AssistantEvent[]> {
  const events: AssistantEvent[] = [];
  await runAssistant({ question: 'pizza hawaiana', trigger: 'enter' }, dependencies, (event) => events.push(event));
  return events;
}

function textOf(events: AssistantEvent[]): string {
  return events.map((event) => (event.type === 'text' ? event.text : '')).join('');
}

/** The cards of the last event, which must be of this type, as `business` or `business:product`. */
function cardsOf(events: AssistantEvent[], type: 'answer' | 'fallback'): string[] {
  const last = events.at(-1);
  if (last?.type !== type) {
    throw new Error(`Expected a final ${type} event, got ${JSON.stringify(events)}`);
  }
  return last.cards.map((card) => (card.product === null ? card.id : `${card.id}:${card.product.id}`));
}

describe('runAssistant: the answer', () => {
  it('streams the text without references, and ends with the cards of what it cites', async () => {
    const model = modelWriting(['Negocio b [B', '1] vende pizza [P1].', ' Y también Negocio a [B2].']);
    const events = await run(setUp({ businesses: ['a', 'b'], products: [['p', 'b']] }, model));

    expect(textOf(events)).toBe('Negocio b vende pizza. Y también Negocio a.');
    expect(events.map(({ type }) => type)).toEqual(['text', 'text', 'text', 'answer']);
    expect(cardsOf(events, 'answer')).toEqual(['b:p', 'a']);
  });

  it('sends every letter, even when the text ends like an unfinished reference', async () => {
    const events = await run(setUp({ businesses: ['a'] }, modelWriting(['Negocio a [B1', ']. Fin ['])));

    expect(textOf(events)).toBe('Negocio a. Fin [');
  });

  it('sends no empty text', async () => {
    const events = await run(setUp({ businesses: ['a'] }, modelWriting(['', 'Hola.', ' [B1', ']'])));

    expect(events.filter(({ type }) => type === 'text')).toEqual([{ type: 'text', text: 'Hola.' }]);
  });

  it('leaves out what it does not cite', async () => {
    const events = await run(setUp({ businesses: ['a', 'b', 'c'] }, modelWriting(['Negocio c [B3].'])));

    expect(cardsOf(events, 'answer')).toEqual(['c']);
  });

  it('drops a citation that was never returned (scenario of that name)', async () => {
    const events = await run(setUp({ businesses: ['a'] }, modelWriting(['Uno [B9] y Negocio a [B1].'])));

    expect(textOf(events)).toBe('Uno y Negocio a.');
    expect(cardsOf(events, 'answer')).toEqual(['a']);
  });

  it('sends the first 5 cards (scenario "More than 5")', async () => {
    const model = modelWriting(['[B6] [B5] [B4] [B3] [B2] [B1]']);
    const events = await run(setUp({ businesses: ['a', 'b', 'c', 'd', 'e', 'f'] }, model));

    expect(cardsOf(events, 'answer')).toEqual(['f', 'e', 'd', 'c', 'b']);
  });

  it('has no cards when it cites nothing (scenario "Off-topic")', async () => {
    const events = await run(setUp({}, modelWriting(['Solo busco en el directorio.'])));

    expect(cardsOf(events, 'answer')).toEqual([]);
  });

  it('comes from one call, with the question and what was retrieved', async () => {
    const dependencies = setUp({ businesses: ['a'] }, modelWriting(['Hola.']));

    await run(dependencies);

    expect(dependencies.streamModel).toHaveBeenCalledOnce();
    const [request] = dependencies.streamModel.mock.calls[0]!;
    expect(request.messages).toHaveLength(1);
    expect(request.messages[0]?.content).toContain('pizza hawaiana');
    expect(request.messages[0]?.content).toContain('Negocio a');
  });

  it('gives the call the time that the run has left', async () => {
    const dependencies = setUp({ businesses: ['a'] }, modelWriting(['Hola.']));
    dependencies.now
      .mockReturnValueOnce(new Date('2026-12-07T17:30:00Z'))
      .mockReturnValueOnce(new Date('2026-12-07T17:30:10Z'));

    await run(dependencies);

    // 25 s of budget, 10 s gone, and 3 s kept for the cards.
    expect(dependencies.streamModel.mock.calls[0]?.[1].timeout).toBe(12_000);
  });

  it('is not asked for when there is no time left', async () => {
    const dependencies = setUp({ businesses: ['a'] });
    dependencies.now
      .mockReturnValueOnce(new Date('2026-12-07T17:30:00Z'))
      .mockReturnValueOnce(new Date('2026-12-07T17:30:21Z'));

    expect(cardsOf(await run(dependencies), 'fallback')).toEqual(['a']);
    expect(dependencies.streamModel).not.toHaveBeenCalled();
  });
});

const READ: Call = ['get_business', { business: 'B1' }];

describe('runAssistant: the tools', () => {
  it('run when the model calls them, and it answers with their results', async () => {
    const model = modelCalling([[READ]], 'Negocio a [B1] está cerrado.');
    const events = await run(setUp({ businesses: ['a'] }, model));

    expect(events.slice(0, 2)).toEqual([
      { type: 'status', activity: 'reading_business' },
      { type: 'text', text: 'Negocio a está cerrado.' },
    ]);
    expect(cardsOf(events, 'answer')).toEqual(['a']);
  });

  it('add what the model wrote, unchanged, and all their results in one message', async () => {
    const calls: Call[] = [READ, ['get_business', { business: '' }], ['get_business', { name: 'a' }]];
    const model = modelCalling([calls]);

    await run(setUp({ businesses: ['a'] }, model));

    const [first, second] = model.mock.calls.map(([request]) => request.messages);
    expect(first).toHaveLength(1);
    expect(second).toEqual([
      first?.[0],
      { role: 'assistant', content: callContent(calls) },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'call-1', content: expect.stringContaining('Negocio a'), is_error: false },
          { type: 'tool_result', tool_use_id: 'call-2', content: expect.any(String), is_error: true },
          { type: 'tool_result', tool_use_id: 'call-3', content: expect.any(String), is_error: true },
        ],
      },
    ]);
  });

  it.each([
    ['search_businesses', { query: 'pizza', openNow: true }, 'checking_hours'],
    ['search_businesses', { query: 'pizza', openNow: false }, 'searching'],
    ['search_businesses', {}, 'searching'],
    ['search_products', { query: 'pizza' }, 'searching'],
    ['get_business', { business: 'B1' }, 'reading_business'],
  ])('show what %s does with %j (scenario "Activities")', async (name, input, activity) => {
    const events = await run(setUp({ businesses: ['a'] }, modelCalling([[[name, input]]])));

    expect(events.filter(({ type }) => type === 'status')).toEqual([{ type: 'status', activity }]);
  });

  it('can find a business to cite that the retrieval did not', async () => {
    const dependencies = setUp({}, modelCalling([[['search_businesses', {}]]], 'Negocio z [B1].'));
    dependencies.listBusinesses.mockResolvedValue([{ ...match('z'), createdAt: new Date('2026-10-01T12:00:00Z') }]);

    expect(cardsOf(await run(dependencies), 'answer')).toEqual(['z']);
  });

  it('run for up to 4 rounds, and a fifth runs nothing (scenario "A fifth round")', async () => {
    const dependencies = setUp({ businesses: ['a'] }, modelCalling([[READ], [READ], [READ], [READ], [READ]]));

    expect(cardsOf(await run(dependencies), 'fallback')).toEqual(['a']);
    expect(dependencies.findBusiness).toHaveBeenCalledTimes(4);
    expect(dependencies.streamModel).toHaveBeenCalledTimes(5);
  });

  it('run up to 6 times, and a round that passes it runs nothing (scenario "A seventh call")', async () => {
    const model = modelCalling([[READ, READ, READ, READ, READ], [READ, READ, READ]]);
    const dependencies = setUp({ businesses: ['a'] }, model);

    expect(cardsOf(await run(dependencies), 'fallback')).toEqual(['a']);
    expect(dependencies.findBusiness).toHaveBeenCalledTimes(5);
  });

  it('end the run with the retrieved cards when the database fails', async () => {
    const dependencies = setUp({ businesses: ['a'] }, modelCalling([[READ]]));
    dependencies.findBusiness.mockRejectedValue(new Error('database failure'));

    expect(cardsOf(await run(dependencies), 'fallback')).toEqual(['a']);
    expect(dependencies.streamModel).toHaveBeenCalledOnce();
  });
});

describe('runAssistant: the budgets', () => {
  /** A model whose first call uses the whole input-token budget, and asks for a tool. */
  const expensiveModel = () => modelCalling([[READ]], 'Listo.', { ...USAGE, cache_read_input_tokens: 30_000 });

  it('end a run that reached its input tokens, and no more tools run', async () => {
    const dependencies = setUp({ businesses: ['a', 'b', 'c', 'd', 'e', 'f'] }, expensiveModel());

    expect(cardsOf(await run(dependencies), 'fallback')).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(dependencies.findBusiness).not.toHaveBeenCalled();
    expect(dependencies.streamModel).toHaveBeenCalledOnce();
  });

  it('end it with the error when nothing was retrieved', async () => {
    expect((await run(setUp({}, expensiveModel()))).at(-1)).toEqual(ERROR);
  });

  it('add up the tokens of all its calls', async () => {
    const third = { ...USAGE, cache_read_input_tokens: 10_000 };
    const dependencies = setUp({ businesses: ['a'] }, modelCalling([[READ], [READ], [READ]], 'Listo.', third));

    expect(cardsOf(await run(dependencies), 'fallback')).toEqual(['a']);
    expect(dependencies.findBusiness).toHaveBeenCalledTimes(2);
  });

  it('do not throw away a complete answer', async () => {
    const model = modelWriting([]);
    model.mockImplementation(
      async () => ({ stop_reason: 'end_turn', usage: { ...USAGE, input_tokens: 30_000 } }) as Anthropic.Message,
    );

    expect(cardsOf(await run(setUp({ businesses: ['a'] }, model)), 'answer')).toEqual([]);
  });

  it('end a run that has no time left for another call', async () => {
    const dependencies = setUp({ businesses: ['a'] }, modelCalling([[READ]]));
    dependencies.now.mockImplementation(
      () => new Date(dependencies.streamModel.mock.calls.length === 0 ? '2026-12-07T17:30:00Z' : '2026-12-07T17:30:21Z'),
    );

    expect(cardsOf(await run(dependencies), 'fallback')).toEqual(['a']);
    expect(dependencies.streamModel).toHaveBeenCalledOnce();
  });

  it('call the model no more once the visitor left (scenario "The visitor left")', async () => {
    const dependencies = setUp({ businesses: ['a'] }, modelCalling([[READ]]));
    dependencies.isClosed.mockReturnValueOnce(false).mockReturnValue(true);

    await run(dependencies);

    expect(dependencies.streamModel).toHaveBeenCalledOnce();
  });
});

/** The only line that the run logged. */
function logOf({ log }: ReturnType<typeof setUp>) {
  expect(log).toHaveBeenCalledOnce();
  return log.mock.calls[0]![0];
}

describe('runAssistant: the log line', () => {
  it('counts what the run did (scenario "A run with one tool")', async () => {
    const dependencies = setUp({ businesses: ['a', 'b'] }, modelCalling([[READ]]));
    dependencies.now
      .mockReturnValueOnce(new Date('2026-12-07T17:30:00.000Z'))
      .mockReturnValue(new Date('2026-12-07T17:30:02.500Z'));

    await runAssistant({ question: 'pizza hawaiana', trigger: 'pause' }, dependencies, () => {});

    expect(logOf(dependencies)).toEqual({
      event: 'assistant_run',
      promptVersion: ASSISTANT_PROMPT_VERSION,
      trigger: 'pause',
      retrieved: 2,
      toolCalls: { get_business: 1 },
      rounds: 1,
      inputTokens: 20,
      outputTokens: 80,
      cacheReadTokens: 1800,
      cacheWriteTokens: 180,
      durationMs: 2500,
      outcome: 'answer',
      reason: null,
    });
  });

  it('counts the calls of each tool', async () => {
    const dependencies = setUp(
      { businesses: ['a'] },
      modelCalling([[READ, READ], [READ, ['search_products', { query: 'pizza' }]]]),
    );

    await run(dependencies);

    expect(logOf(dependencies)).toMatchObject({ rounds: 2, toolCalls: { get_business: 3, search_products: 1 } });
  });

  it.each([
    ['refusal', modelWriting(['Hola'], 'refusal')],
    ['max_tokens', modelWriting(['Hola'], 'max_tokens')],
    ['tool_limit', modelCalling([[READ, READ, READ, READ, READ, READ, READ]])],
    ['input_token_budget', modelCalling([[READ]], '', { ...USAGE, input_tokens: 30_000 })],
  ])('says that "%s" stopped the run', async (reason, model) => {
    const dependencies = setUp({ businesses: ['a'] }, model);

    await run(dependencies);

    expect(logOf(dependencies)).toMatchObject({ outcome: 'fallback', reason });
  });

  it('says that the time ran out', async () => {
    const dependencies = setUp({ businesses: ['a'] });
    dependencies.now
      .mockReturnValueOnce(new Date('2026-12-07T17:30:00Z'))
      .mockReturnValue(new Date('2026-12-07T17:30:21Z'));

    await run(dependencies);

    expect(logOf(dependencies)).toMatchObject({ outcome: 'fallback', reason: 'time_budget' });
  });

  it('says that the visitor left', async () => {
    const dependencies = setUp({ businesses: ['a'] });
    dependencies.isClosed.mockReturnValue(true);

    await run(dependencies);

    expect(logOf(dependencies)).toMatchObject({ outcome: 'fallback', reason: 'visitor_left' });
  });

  it('says that the visitor left, when that is what ended the call', async () => {
    const dependencies = setUpFailing({ businesses: ['a'] }, new Error('aborted'));
    dependencies.isClosed.mockReturnValueOnce(false).mockReturnValue(true);

    await run(dependencies);

    expect(logOf(dependencies)).toMatchObject({ reason: 'visitor_left' });
  });

  it('names the error, with its HTTP status, such as the spending limit (scenario of that name)', async () => {
    const error = Object.assign(new Error('"pizza hawaiana" was refused'), { name: 'BadRequestError', status: 400 });
    const dependencies = setUpFailing({ businesses: ['a'] }, error);

    expect(cardsOf(await run(dependencies), 'fallback')).toEqual(['a']);
    expect(logOf(dependencies)).toMatchObject({ outcome: 'fallback', reason: 'BadRequestError 400' });
    expect(dependencies.streamModel).toHaveBeenCalledOnce();
  });

  it('says why there was nothing to show', async () => {
    const dependencies = setUp();
    dependencies.embed.mockRejectedValue(new EmbeddingFailed('HTTP 429', 429));

    await run(dependencies);

    expect(logOf(dependencies)).toMatchObject({ retrieved: 0, outcome: 'error', reason: 'EmbeddingFailed 429' });
  });

  it('names an error that has no HTTP status', async () => {
    const dependencies = setUp();
    dependencies.searchProducts.mockRejectedValue(
      Object.assign(new Error('database is paused'), { name: 'DatabaseResumingException' }),
    );

    await run(dependencies);

    expect(logOf(dependencies)).toMatchObject({ outcome: 'error', reason: 'DatabaseResumingException' });
  });

  it('holds no text (scenario "No text in the logs")', async () => {
    const answered = setUp(
      { businesses: ['a'], products: [['p', 'a']] },
      modelCalling([[['search_products', { query: 'buscado' }]]], 'Respuesta [B1].'),
    );
    const failed = setUpFailing({ businesses: ['a'] }, new Error('provider said: pizza hawaiana'));

    await run(answered);
    await run(failed);

    for (const dependencies of [answered, failed]) {
      expect(JSON.stringify(logOf(dependencies))).not.toMatch(/hawaiana|buscado|Respuesta|Negocio|provider/i);
    }
  });
});

describe('runAssistant: the retrieved cards', () => {
  it('are the final event when the model fails, each with the product that matched', async () => {
    const events = await run(setUpFailing({ businesses: ['a', 'b'], products: [['p', 'b'], ['q', 'c']] }));

    expect(events).toHaveLength(1);
    expect(cardsOf(events, 'fallback')).toEqual(['b:p', 'a', 'c:q']);
  });

  it.each(['refusal', 'max_tokens', 'pause_turn', 'model_context_window_exceeded'] as const)(
    'are the final event when the model stops with "%s", whatever it cited',
    async (stopReason) => {
      const model = modelWriting(['Negocio b [B2] vende'], stopReason);
      const events = await run(setUp({ businesses: ['a', 'b'] }, model));

      expect(cardsOf(events, 'fallback')).toEqual(['a', 'b']);
      expect(model).toHaveBeenCalledOnce();
    },
  );

  it('sends the first 5 of the 6 retrieved', async () => {
    const dependencies = setUpFailing({ businesses: ['a', 'b', 'c', 'd', 'e', 'f'] });

    expect(cardsOf(await run(dependencies), 'fallback')).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(dependencies.findCardRows).toHaveBeenCalledExactlyOnceWith(['a', 'b', 'c', 'd', 'e']);
  });

  it('leaves out a business that is no longer active', async () => {
    const dependencies = setUpFailing({ businesses: ['a', 'b'] });
    dependencies.findCardRows.mockResolvedValue([row('b')]);

    expect(cardsOf(await run(dependencies), 'fallback')).toEqual(['b']);
  });
});

describe('runAssistant: the error', () => {
  it('is the only event when the model fails and nothing was retrieved', async () => {
    expect(await run(setUpFailing())).toEqual([ERROR]);
  });

  it('is the only event when the model fails and no retrieved business is active any more', async () => {
    const dependencies = setUpFailing({ businesses: ['a'] });
    dependencies.findCardRows.mockResolvedValue([]);

    expect(await run(dependencies)).toEqual([ERROR]);
  });

  it('is the only event when the question cannot be embedded, and nothing else is called', async () => {
    const dependencies = setUp({ businesses: ['a'] });
    dependencies.embed.mockRejectedValue(new EmbeddingFailed('HTTP 429', 429));

    expect(await run(dependencies)).toEqual([ERROR]);
    expect(dependencies.searchBusinesses).not.toHaveBeenCalled();
    expect(dependencies.streamModel).not.toHaveBeenCalled();
  });

  it.each(['searchBusinesses', 'searchProducts'] as const)(
    'is the only event when the database fails in %s, and the model is not called',
    async (name) => {
      const dependencies = setUp({ businesses: ['a'] });
      dependencies[name].mockRejectedValue(new Error('database failure'));

      expect(await run(dependencies)).toEqual([ERROR]);
      expect(dependencies.streamModel).not.toHaveBeenCalled();
    },
  );

  it('is the final event when the cards cannot be read', async () => {
    const dependencies = setUp({ businesses: ['a'] }, modelWriting(['Negocio a [B1].']));
    dependencies.findCardRows.mockRejectedValue(new Error('database failure'));

    expect((await run(dependencies)).at(-1)).toEqual(ERROR);
  });
});
