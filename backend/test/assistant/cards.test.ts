import { describe, expect, it, vi } from 'vitest';
import { buildCards, type FindCardRows } from '../../src/assistant/cards.ts';
import type { ReferenceTarget } from '../../src/assistant/references.ts';
import type { BusinessRow } from '../../src/domain/business.ts';
import type { ProductMatch } from '../../src/repositories/hybridSearchRepository.ts';

// directory-assistant spec, "Grounded citations" and "Retrieved cards when the assistant cannot answer"; add-directory-
// assistant design D-19. Every business and product here is invented.

function row(id: string, changes: Partial<BusinessRow> = {}): BusinessRow {
  return {
    id,
    name: `Negocio ${id}`,
    category: 'Comida',
    locationSummary: 'Local 3',
    hasPhysicalStore: true,
    whatsappNumber: '573001234567',
    createdAt: new Date('2026-10-01T12:00:00Z'),
    websiteUrl: 'https://example.com/negocio',
    openingHours: '[{"dayOfWeek":1,"opens":"08:00","closes":"18:00"}]',
    mapsUrl: null,
    description: 'Una descripción.',
    instagramUrl: null,
    hasCatalog: true,
    closedOn: '2026-12-07',
    storeName: 'negocio_a',
    ...changes,
  };
}

function product(id: string, businessId: string): ProductMatch {
  return {
    id,
    category: 'Pizzas',
    name: 'Pizza hawaiana',
    variant: 'Mediana',
    description: 'Con piña.',
    price: 32000,
    priceNote: 'Desde',
    currency: 'COP',
    business: {
      id: businessId,
      name: `Negocio ${businessId}`,
      category: 'Comida',
      locationSummary: 'Local 3',
      hasPhysicalStore: true,
      description: null,
    },
  };
}

function cited(businessId: string, citedProduct: ProductMatch | null = null): ReferenceTarget {
  return { businessId, product: citedProduct };
}

/** A `findCardRows` that answers with these rows, in this order, whatever the ids. */
function rowsOf(...rows: BusinessRow[]) {
  return vi.fn<FindCardRows>(async () => rows);
}

describe('buildCards', () => {
  it('gives each card exactly the fields of "Card fields"', async () => {
    const [card] = await buildCards([cited('a', product('p', 'a'))], rowsOf(row('a')));

    expect(card).toEqual({
      id: 'a',
      name: 'Negocio a',
      category: 'Comida',
      locationSummary: 'Local 3',
      hasPhysicalStore: true,
      whatsappNumber: '573001234567',
      hasCatalog: true,
      openingHours: [{ dayOfWeek: 1, opens: '08:00', closes: '18:00' }],
      closedOn: '2026-12-07',
      storeName: 'negocio_a',
      product: {
        id: 'p',
        name: 'Pizza hawaiana',
        variant: 'Mediana',
        price: 32000,
        priceNote: 'Desde',
        currency: 'COP',
      },
    });
  });

  // directory-assistant spec, "Grounded citations": the card links where the tile does (add-store-slugs design D-3).
  it('carries a null store name for a business without one', async () => {
    const [card] = await buildCards([cited('a')], rowsOf(row('a', { storeName: null })));

    expect(card?.storeName).toBeNull();
  });

  it('has no product when the business was cited without one', async () => {
    const [card] = await buildCards([cited('a')], rowsOf(row('a')));

    expect(card?.product).toBeNull();
  });

  it('attaches each product to the card of its own business', async () => {
    const cards = await buildCards(
      [cited('a', product('p1', 'a')), cited('b'), cited('c', product('p2', 'c'))],
      rowsOf(row('a'), row('b'), row('c')),
    );

    expect(cards.map((card) => [card.id, card.product?.id ?? null])).toEqual([
      ['a', 'p1'],
      ['b', null],
      ['c', 'p2'],
    ]);
  });

  it('follows the order of the citations, not the order of the rows', async () => {
    const cards = await buildCards([cited('b'), cited('c'), cited('a')], rowsOf(row('a'), row('b'), row('c')));

    expect(cards.map((card) => card.id)).toEqual(['b', 'c', 'a']);
  });

  it('keeps the first 5 businesses, and reads no other', async () => {
    const findRows = rowsOf(...['a', 'b', 'c', 'd', 'e', 'f'].map((id) => row(id)));

    const cards = await buildCards(['f', 'e', 'd', 'c', 'b', 'a'].map((id) => cited(id)), findRows);

    expect(cards.map((card) => card.id)).toEqual(['f', 'e', 'd', 'c', 'b']);
    expect(findRows.mock.calls).toEqual([[['f', 'e', 'd', 'c', 'b']]]);
  });

  it('gives no card to a business that is no longer active, so has no row', async () => {
    const cards = await buildCards([cited('a'), cited('b'), cited('c')], rowsOf(row('a'), row('c')));

    expect(cards.map((card) => card.id)).toEqual(['a', 'c']);
  });

  it('gives no cards without citations', async () => {
    expect(await buildCards([], rowsOf())).toEqual([]);
  });

  it('follows the rules of "Business list API" for what is stored', async () => {
    const [card] = await buildCards(
      [cited('a')],
      rowsOf(
        row('a', {
          whatsappNumber: '+57 (300) 123-4567',
          openingHours: '[{"dayOfWeek":1,"opens":"18:00","closes":"09:00"}]',
          closedOn: 'ayer',
        }),
      ),
    );

    expect(card).toMatchObject({ whatsappNumber: '573001234567', openingHours: [], closedOn: null });
  });

  it('has no WhatsApp number when the stored one is invalid', async () => {
    const [card] = await buildCards([cited('a')], rowsOf(row('a', { whatsappNumber: '123' })));

    expect(card?.whatsappNumber).toBeNull();
  });

  it('lets a failure of the database reach the run', async () => {
    const findRows: FindCardRows = () => Promise.reject(new Error('The database failed'));

    await expect(buildCards([cited('a')], findRows)).rejects.toThrow('The database failed');
  });
});
