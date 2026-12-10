import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { runAssistant, type AssistantDependencies, type AssistantEvent } from '../../src/assistant/assistantService.ts';
import type { BusinessRow } from '../../src/domain/business.ts';
import type { BusinessMatch, ProductMatch } from '../../src/repositories/hybridSearchRepository.ts';
import { EmbeddingFailed } from '../../src/search/voyageClient.ts';

// directory-assistant spec, "Assistant stream", "Grounded citations", "Retrieved cards when the assistant cannot
// answer", and "Assistant failures"; add-directory-assistant design D-10 and D-11. No test calls a model. Every business and product here is invented.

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

/** A model that writes these parts of text, and then stops for this reason. */
function modelWriting(deltas: string[], stopReason: Anthropic.StopReason = 'end_turn') {
  return vi.fn<AssistantDependencies['streamModel']>(async (_request, { onText }) => {
    deltas.forEach(onText);
    return { stop_reason: stopReason } as Anthropic.Message;
  });
}

function setUp({ businesses = [], products = [] }: Found = {}, streamModel = modelWriting([])) {
  return {
    embed: vi.fn<AssistantDependencies['embed']>(async () => [[0.1, 0.2]]),
    searchBusinesses: vi.fn<AssistantDependencies['searchBusinesses']>(async () => businesses.map(match)),
    searchProducts: vi.fn<AssistantDependencies['searchProducts']>(async () =>
      products.map(([id, businessId]) => product(id, businessId)),
    ),
    findCardRows: vi.fn<AssistantDependencies['findCardRows']>(async (ids) => ids.map(row)),
    streamModel,
    now: vi.fn<AssistantDependencies['now']>(() => new Date('2026-12-07T17:30:00Z')),
  };
}

/** The same, with a model that fails. */
function setUpFailing(found: Found = {}) {
  return setUp(
    found,
    vi.fn<AssistantDependencies['streamModel']>(async () => {
      throw new Error('model failure');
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

describe('runAssistant: the retrieved cards', () => {
  it('are the final event when the model fails, each with the product that matched', async () => {
    const events = await run(setUpFailing({ businesses: ['a', 'b'], products: [['p', 'b'], ['q', 'c']] }));

    expect(events).toHaveLength(1);
    expect(cardsOf(events, 'fallback')).toEqual(['b:p', 'a', 'c:q']);
  });

  it.each(['refusal', 'max_tokens', 'tool_use', 'pause_turn', 'model_context_window_exceeded'] as const)(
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
