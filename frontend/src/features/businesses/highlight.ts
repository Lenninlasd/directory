import { foldLetters, normalizeForMatching } from './directory.ts';

export interface HighlightSegment {
  text: string;
  isMatch: boolean;
}

/**
 * A text split where the search text matches it, with the rules of the search: "cafe" marks "Café" (directory spec,
 * "Search", scenario "Highlight"; add-directory-assistant design D-29). The match is found in the folded text, and
 * `positions` gives the place of each of its letters in the original one.
 */
export function highlightSegments(text: string, searchText: string): HighlightSegment[] {
  const term = normalizeForMatching(searchText);
  let folded = '';
  const positions: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    for (const letter of foldLetters(text.charAt(index))) {
      folded += letter;
      positions.push(index);
    }
  }
  positions.push(text.length);

  const segments: HighlightSegment[] = [];
  let start = 0;
  let match = term === '' ? -1 : folded.indexOf(term);
  while (match !== -1) {
    const matchEnd = match + term.length;
    segments.push({ text: text.slice(start, positions[match]), isMatch: false });
    segments.push({ text: text.slice(positions[match], positions[matchEnd]), isMatch: true });
    start = positions[matchEnd] ?? text.length;
    match = folded.indexOf(term, matchEnd);
  }
  segments.push({ text: text.slice(start), isMatch: false });
  return segments.filter((segment) => segment.text !== '');
}
