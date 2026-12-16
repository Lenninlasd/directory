import { describe, expect, it } from 'vitest';
import { createCitationFilter, type CitationFilter } from '../../src/assistant/citationFilter.ts';
import { createReferences } from '../../src/assistant/references.ts';
import type { ProductMatch } from '../../src/repositories/hybridSearchRepository.ts';

// directory-assistant spec, "Grounded citations"; add-directory-assistant design D-14. Every row here is invented.

function product(id: string, businessId: string): ProductMatch {
  return {
    id,
    category: null,
    name: `Producto ${id}`,
    variant: null,
    description: null,
    price: 32000,
    priceNote: null,
    currency: 'COP',
    business: {
      id: businessId,
      name: `Negocio ${businessId}`,
      category: 'Restaurantes',
      locationSummary: 'Local 3',
      hasPhysicalStore: true,
      description: null,
    },
  };
}

const firstOfB = product('product-1', 'business-b');
const secondOfB = product('product-2', 'business-b');
const firstOfC = product('product-3', 'business-c');

/** A filter of a run that returned the businesses a, b, and c (B1 to B3) and three products (P1 to P3). */
function newFilter(): CitationFilter {
  const references = createReferences();
  ['business-a', 'business-b', 'business-c'].forEach((id) => references.forBusiness(id));
  [firstOfB, secondOfB, firstOfC].forEach((match) => references.forProduct(match));
  return createCitationFilter(references);
}

/** The text the visitor sees when the model's text arrives in these deltas. */
function visibleText(filter: CitationFilter, deltas: readonly string[]): string {
  return deltas.map((delta) => filter.push(delta)).join('') + filter.flush();
}

const ANSWER = 'Pizza Nostra [B2] vende pizza hawaiana [P1].';
const VISIBLE = 'Pizza Nostra vende pizza hawaiana.';
const CITATIONS = [{ businessId: 'business-b', product: firstOfB }];

describe('markers are removed from the text', () => {
  it('removes whole markers with the space before them', () => {
    const filter = newFilter();

    expect(visibleText(filter, [ANSWER])).toBe(VISIBLE);
    expect(filter.citations()).toEqual(CITATIONS);
  });

  it('removes markers split in two at any place', () => {
    for (let cut = 0; cut <= ANSWER.length; cut += 1) {
      const filter = newFilter();

      expect(visibleText(filter, [ANSWER.slice(0, cut), ANSWER.slice(cut)]), `cut at ${cut}`).toBe(VISIBLE);
      expect(filter.citations(), `cut at ${cut}`).toEqual(CITATIONS);
    }
  });

  it('removes markers that arrive letter by letter', () => {
    const filter = newFilter();

    expect(visibleText(filter, [...ANSWER])).toBe(VISIBLE);
    expect(filter.citations()).toEqual(CITATIONS);
  });

  it.each([
    ['together', 'Nostra [B2][P1] abre.', 'Nostra abre.'],
    ['separated by a space', 'Nostra [B2] [P1] abre.', 'Nostra abre.'],
    ['without a space before', 'Nostra[B2], abre.', 'Nostra, abre.'],
    ['of unknown references', 'Nostra [B9] abre.', 'Nostra abre.'],
    ['with the longest number', 'Nostra [B999] abre.', 'Nostra abre.'],
    ['at the end', 'Abre Nostra [B2]', 'Abre Nostra'],
  ])('removes markers %s', (_case, text, visible) => {
    expect(visibleText(newFilter(), [text])).toBe(visible);
    expect(visibleText(newFilter(), [...text])).toBe(visible);
  });
});

describe('text that is not a marker', () => {
  it.each([
    'Abre hoy [según su horario] hasta las 6.',
    'La lista [1] y la [Bebida] y [P] y [b2].',
    'Pizza [B1234] y [B12 ] también.',
    'Termina con [B2',
    'Termina con [',
    'Dos  espacios y un final  ',
    'Primera línea\n\nSegunda línea',
  ])('comes out unchanged: "%s"', (text) => {
    const filter = newFilter();

    expect(visibleText(newFilter(), [text])).toBe(text);
    expect(visibleText(filter, [...text])).toBe(text);
    expect(filter.citations()).toEqual([]);
  });

  it('is released as it arrives when it has no marker', () => {
    const filter = newFilter();

    expect(filter.push('Pizza')).toBe('Pizza');
    expect(filter.push(' Nostra')).toBe(' Nostra');
  });

  it.each(['[según', '[B1234', '[P12x]', '[[[[[['])('is released within 6 characters of its bracket: "%s"', (text) => {
    const filter = newFilter();
    const released = [...text.slice(0, 6)].map((letter) => filter.push(letter)).join('');

    expect(released.startsWith('[')).toBe(true);
  });

  it('is released once by flush, and the filter goes on after it', () => {
    const filter = newFilter();
    filter.push('Voy a buscar [');

    expect(filter.flush()).toBe(' [');
    expect(filter.flush()).toBe('');
    expect(filter.push('B2] Nostra [B3].')).toBe('B2] Nostra.');
    expect(filter.citations()).toEqual([{ businessId: 'business-c', product: null }]);
  });
});

describe('citations', () => {
  function citationsOf(text: string) {
    const filter = newFilter();
    visibleText(filter, [text]);
    return filter.citations();
  }

  it('come in the order cited, without repeats', () => {
    expect(citationsOf('C [B3], A [B1], otra vez C [B3] y A [B1].')).toEqual([
      { businessId: 'business-c', product: null },
      { businessId: 'business-a', product: null },
    ]);
  });

  it('count a product for its business', () => {
    expect(citationsOf('Hay [P3] y A [B1].')).toEqual([
      { businessId: 'business-c', product: firstOfC },
      { businessId: 'business-a', product: null },
    ]);
  });

  it('keep the place of a business whose product is cited later', () => {
    expect(citationsOf('B [B2], A [B1], y B vende [P1].')).toEqual([
      { businessId: 'business-b', product: firstOfB },
      { businessId: 'business-a', product: null },
    ]);
  });

  it('keep the first product cited of a business', () => {
    expect(citationsOf('B vende [P2] y [P1], en B [B2].')).toEqual([{ businessId: 'business-b', product: secondOfB }]);
  });

  it('drop the references that the run never returned', () => {
    expect(citationsOf('X [B9], Y [P9], A [B1].')).toEqual([{ businessId: 'business-a', product: null }]);
  });

  it('are none when nothing is cited', () => {
    expect(citationsOf('Solo busco en el directorio.')).toEqual([]);
  });
});
