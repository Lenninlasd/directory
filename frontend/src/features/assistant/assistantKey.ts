import { foldLetters } from '../businesses/directory.ts';

const MIN_LENGTH = 3;

/**
 * What identifies a question, so "¿Pizza hawaiana?" and "pizza  hawaiana" share one run: lowercase, without accents,
 * with single spaces, and without signs at its ends (directory-assistant spec, "Assistant runs").
 */
export function assistantKey(text: string): string {
  return foldLetters(text)
    .replace(/\s+/g, ' ')
    .replace(/^[ ¿?¡!.,]+|[ ¿?¡!.,]+$/g, '');
}

/** Whether a text has enough characters to ask about, counting an emoji as one, as the assistant route does. */
export function isLongEnough(text: string): boolean {
  return [...text.trim()].length >= MIN_LENGTH;
}
