import { describe, expect, it, vi } from 'vitest';
import { runAssistant, type AssistantDependencies, type AssistantEvent } from '../../src/assistant/assistantService.ts';
import type { BusinessRow } from '../../src/domain/business.ts';
import type { BusinessMatch, ProductMatch } from '../../src/repositories/hybridSearchRepository.ts';
import { EmbeddingFailed } from '../../src/search/voyageClient.ts';

// directory-assistant spec, "Assistant stream", "Retrieved cards when the assistant cannot answer", and "Assistant
// failures"; add-directory-assistant design D-10. Every business and product here is invented.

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

function setUp({ businesses = [], products = [] }: Found = {}) {
  return {
    embed: vi.fn<AssistantDependencies['embed']>(async () => [[0.1, 0.2]]),
    searchBusinesses: vi.fn<AssistantDependencies['searchBusinesses']>(async () => businesses.map(match)),
    searchProducts: vi.fn<AssistantDependencies['searchProducts']>(async () =>
      products.map(([id, businessId]) => product(id, businessId)),
    ),
    findCardRows: vi.fn<AssistantDependencies['findCardRows']>(async (ids) => ids.map(row)),
  };
}

/** Runs the assistant and returns the events it sent. */
async function run(dependencies: AssistantDependencies): Promise<AssistantEvent[]> {
  const events: AssistantEvent[] = [];
  await runAssistant({ question: 'pizza hawaiana', trigger: 'enter' }, dependencies, (event) => events.push(event));
  return events;
}

/** The cards of the one event sent, as `business` or `business:product`. */
function cardsOf(events: AssistantEvent[]): string[] {
  const [event] = events;
  if (events.length !== 1 || event?.type !== 'fallback') {
    throw new Error(`Expected one fallback event, got ${JSON.stringify(events)}`);
  }
  return event.cards.map((card) => (card.product === null ? card.id : `${card.id}:${card.product.id}`));
}

describe('runAssistant: the retrieved cards', () => {
  it('ends with the cards of the businesses found, each with the product that matched', async () => {
    const events = await run(setUp({ businesses: ['a', 'b'], products: [['p', 'b'], ['q', 'c']] }));

    expect(cardsOf(events)).toEqual(['b:p', 'a', 'c:q']);
  });

  it('sends the first 5 of the 6 retrieved', async () => {
    const dependencies = setUp({ businesses: ['a', 'b', 'c', 'd', 'e', 'f'] });

    expect(cardsOf(await run(dependencies))).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(dependencies.findCardRows).toHaveBeenCalledExactlyOnceWith(['a', 'b', 'c', 'd', 'e']);
  });

  it('leaves out a business that is no longer active', async () => {
    const dependencies = setUp({ businesses: ['a', 'b'] });
    dependencies.findCardRows.mockResolvedValue([row('b')]);

    expect(cardsOf(await run(dependencies))).toEqual(['b']);
  });
});

describe('runAssistant: the error', () => {
  it('is the only event when nothing was retrieved', async () => {
    expect(await run(setUp())).toEqual([ERROR]);
  });

  it('is the only event when no retrieved business is active any more', async () => {
    const dependencies = setUp({ businesses: ['a'] });
    dependencies.findCardRows.mockResolvedValue([]);

    expect(await run(dependencies)).toEqual([ERROR]);
  });

  it('is the only event when the question cannot be embedded, and the database is not read', async () => {
    const dependencies = setUp({ businesses: ['a'] });
    dependencies.embed.mockRejectedValue(new EmbeddingFailed('HTTP 429', 429));

    expect(await run(dependencies)).toEqual([ERROR]);
    expect(dependencies.searchBusinesses).not.toHaveBeenCalled();
  });

  it.each(['searchBusinesses', 'searchProducts', 'findCardRows'] as const)(
    'is the only event when the database fails in %s',
    async (name) => {
      const dependencies = setUp({ businesses: ['a'] });
      dependencies[name].mockRejectedValue(new Error('database failure'));

      expect(await run(dependencies)).toEqual([ERROR]);
    },
  );
});
