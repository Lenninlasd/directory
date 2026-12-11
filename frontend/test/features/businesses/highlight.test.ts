import { describe, expect, it } from 'vitest';
import { highlightSegments } from '../../../src/features/businesses/highlight.ts';

/** The segments as one string, with the matches in brackets. */
function marked(text: string, searchText: string): string {
  return highlightSegments(text, searchText)
    .map((segment) => (segment.isMatch ? `[${segment.text}]` : segment.text))
    .join('');
}

// directory spec, "Search", scenarios "Highlight" and "Highlight with accents and ñ".
describe('highlightSegments', () => {
  it('splits the text into plain and matching segments', () => {
    expect(highlightSegments('Café del Río', 'cafe')).toEqual([
      { text: 'Café', isMatch: true },
      { text: ' del Río', isMatch: false },
    ]);
  });

  it.each([
    ['Peña', 'pena', '[Peña]'],
    ['Café del Río', 'CAFÉ', '[Café] del Río'],
    ['Café del Río', '  rio ', 'Café del [Río]'],
    ['Café del Río', 'del ri', 'Café [del Rí]o'],
    ['Panadería', 'a', 'P[a]n[a]derí[a]'],
  ])('in "%s", "%s" marks %s', (text, searchText, expected) => {
    expect(marked(text, searchText)).toBe(expected);
  });

  it('keeps the accent of a letter written as two characters inside the match', () => {
    const decomposed = 'Café del Río'.normalize('NFD');

    expect(marked(decomposed, 'cafe')).toBe(`[${'Café'.normalize('NFD')}]${' del Río'.normalize('NFD')}`);
  });

  it.each(['xyz', '', '   '])('gives one plain segment for "%s", which matches nothing', (searchText) => {
    expect(highlightSegments('Café del Río', searchText)).toEqual([{ text: 'Café del Río', isMatch: false }]);
  });
});
