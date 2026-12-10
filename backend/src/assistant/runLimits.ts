// directory-assistant spec, "Assistant tools"; add-directory-assistant design D-12 and D-16.

const MAX_QUERY_LENGTH = 100;

/**
 * Whether a tool's `query`, already trimmed, has 1 to 100 characters. It is checked here because a strict tool's
 * schema may declare no length.
 */
export function isValidQuery(query: string): boolean {
  const length = [...query].length;
  return length >= 1 && length <= MAX_QUERY_LENGTH;
}
