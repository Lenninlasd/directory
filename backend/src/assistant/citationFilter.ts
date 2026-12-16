import type { References, ReferenceTarget } from './references.ts';

// directory-assistant spec, "Grounded citations"; add-directory-assistant design D-14.

/** A citation marker, such as ` [B2]` or `[P5]`, with the spaces before it. At most 6 characters from the bracket. */
const MARKER = / *\[([BP]\d{1,3})\]/g;

/** The end of a text that the next delta could turn into a marker: spaces, then maybe an unfinished marker. */
const UNFINISHED_MARKER = / *(?:\[(?:[BP]\d{0,3})?)?$/;

/** Removes the citation markers from the model's streamed text, and remembers what they cite. */
export interface CitationFilter {
  /** Takes the next part of the model's text, and returns the text that can be shown now. */
  push(delta: string): string;
  /** Returns the text still held back, once the model's message has ended. */
  flush(): string;
  /** The businesses cited so far, in the order cited, each with the first of its products cited. */
  citations(): ReferenceTarget[];
}

export function createCitationFilter(references: Pick<References, 'resolve'>): CitationFilter {
  const cited = new Set<string>();
  let held = '';

  return {
    push(delta) {
      const text = (held + delta).replace(MARKER, (_marker, reference: string) => {
        cited.add(reference);
        return '';
      });
      // It always matches: at worst, the empty end of the text.
      const heldFrom = text.search(UNFINISHED_MARKER);
      held = text.slice(heldFrom);
      return text.slice(0, heldFrom);
    },

    flush() {
      const text = held;
      held = '';
      return text;
    },

    citations() {
      const byBusiness = new Map<string, ReferenceTarget>();
      for (const reference of cited) {
        const target = references.resolve(reference);
        if (target === undefined) {
          continue;
        }
        const product = byBusiness.get(target.businessId)?.product ?? target.product;
        // Setting a key again keeps its place, so the order is that of the first citation.
        byBusiness.set(target.businessId, { businessId: target.businessId, product });
      }
      return [...byBusiness.values()];
    },
  };
}
