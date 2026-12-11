import { describe, expect, it } from 'vitest';
import { assistantKey, isLongEnough } from '../../../src/features/assistant/assistantKey.ts';

// directory-assistant spec, "Assistant runs", scenario "Equivalent questions".
describe('assistantKey', () => {
  it.each(['¿Pizza  Hawaiana?', ' pizza hawaiana ', '¡PIZZA HAWAIANA!', 'pizzá hawaiana...', ' ¿ pizza\thawaiana ?, '])(
    'turns "%s" into "pizza hawaiana"',
    (text) => {
      expect(assistantKey(text)).toBe('pizza hawaiana');
    },
  );

  it('keeps the signs in the middle of a question', () => {
    expect(assistantKey('¿Abren hoy? ¿Y mañana, a las 8.30?')).toBe('abren hoy? ¿y manana, a las 8.30');
  });
});

describe('isLongEnough', () => {
  it.each([
    ['', false],
    ['   ', false],
    ['  ab  ', false],
    ['a😀', false],
    [' abc ', true],
  ])('"%s": %s', (text, expected) => {
    expect(isLongEnough(text)).toBe(expected);
  });
});
