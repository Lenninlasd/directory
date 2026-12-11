import { describe, expect, it } from 'vitest';
import { ASSISTANT_TOOLS } from '../../src/assistant/assistantTools.ts';
import { buildModelRequest, buildQuestionMessage } from '../../src/assistant/modelRequest.ts';
import { createReferences } from '../../src/assistant/references.ts';
import type { RetrievedBusiness } from '../../src/assistant/retrieval.ts';

// directory-assistant spec, "Retrieval before the answer" and "References"; add-directory-assistant design D-12,
// D-13, and D-15. Every business and product here is invented.

// As the database returns it: with more fields than the model may see.
const BUSINESS = {
  id: 'business-id',
  name: 'Pizza Inventada',
  category: 'Pizzería',
  locationSummary: 'Local 3',
  hasPhysicalStore: true,
  description: '  Pizzas al horno.  ',
  openingHours: '[{"dayOfWeek":1,"opens":"08:00","closes":"18:00"}]',
  closedOn: '2026-12-07',
};

const RETRIEVED: RetrievedBusiness[] = [
  {
    business: BUSINESS,
    product: {
      id: 'product-id',
      category: 'Pizzas',
      name: 'Pizza hawaiana',
      variant: 'Personal',
      description: 'Con piña.',
      price: 18000,
      priceNote: null,
      currency: 'COP',
      business: BUSINESS,
    },
  },
  { business: { ...BUSINESS, id: 'other-id', name: 'Otra Inventada', description: null }, product: null },
];

function contentFor(question: string, retrieved: RetrievedBusiness[] = []): string {
  return String(buildQuestionMessage(question, retrieved, createReferences()).content);
}

function directoryDataOf(content: string): unknown {
  return JSON.parse(/<directory_data>\n(.*)\n<\/directory_data>/s.exec(content)?.[1] ?? '');
}

describe('buildModelRequest', () => {
  const messages = [buildQuestionMessage('pizza', [], createReferences())];

  it('asks Claude Sonnet 5.5 with low effort, and nothing else that changes how it thinks', () => {
    const request = buildModelRequest(messages);

    expect(request).toMatchObject({
      model: 'claude-sonnet-5-5',
      max_tokens: 4000,
      output_config: { effort: 'low' },
      messages,
    });
    expect(request).not.toHaveProperty('thinking');
    expect(request).not.toHaveProperty('tool_choice');
    expect(request).not.toHaveProperty('fallbacks');
  });

  it('sends the three tools, in their fixed order', () => {
    expect(buildModelRequest(messages).tools).toEqual(ASSISTANT_TOOLS);
  });

  it('caches the system prompt, and the conversation', () => {
    const request = buildModelRequest(messages);

    expect(request.system).toEqual([
      { type: 'text', text: expect.any(String), cache_control: { type: 'ephemeral' } },
    ]);
    expect(request.cache_control).toEqual({ type: 'ephemeral' });
  });

  it('sends the same system prompt for every question, with no date', () => {
    const other = buildModelRequest([buildQuestionMessage('corte de barba', RETRIEVED, createReferences())]);

    expect(other.system).toEqual(buildModelRequest(messages).system);
    expect(JSON.stringify(other.system)).not.toMatch(/\b20\d\d\b/);
  });
});

describe('buildQuestionMessage', () => {
  it('holds the question, and then the directory data', () => {
    const { role, content } = buildQuestionMessage('pizza hawaiana', [], createReferences());

    expect(role).toBe('user');
    expect(content).toBe(
      '<question>\npizza hawaiana\n</question>\n<directory_data>\n[]\n</directory_data>',
    );
  });

  it('holds exactly the fields of "What the context holds", in order', () => {
    const data = directoryDataOf(contentFor('pizza', RETRIEVED));

    const expected = [
      {
        reference: 'B1',
        name: 'Pizza Inventada',
        category: 'Pizzería',
        locationSummary: 'Local 3',
        description: 'Pizzas al horno.',
        hasPhysicalStore: true,
        product: {
          reference: 'P1',
          category: 'Pizzas',
          name: 'Pizza hawaiana',
          variant: 'Personal',
          description: 'Con piña.',
          price: 18000,
          priceNote: null,
          currency: 'COP',
        },
      },
      {
        reference: 'B2',
        name: 'Otra Inventada',
        category: 'Pizzería',
        locationSummary: 'Local 3',
        description: null,
        hasPhysicalStore: true,
        product: null,
      },
    ];
    expect(JSON.stringify(data)).toBe(JSON.stringify(expected));
  });

  it('holds no id, hours, or closing (scenario "No ids reach the model")', () => {
    const content = contentFor('pizza', RETRIEVED);

    for (const secret of ['business-id', 'other-id', 'product-id', 'opens', '2026-12-07']) {
      expect(content).not.toContain(secret);
    }
  });

  it('gives the references that the run resolves', () => {
    const references = createReferences();

    buildQuestionMessage('pizza', RETRIEVED, references);

    expect(references.resolve('B2')?.businessId).toBe('other-id');
    expect(references.resolve('P1')?.product?.id).toBe('product-id');
  });
});
