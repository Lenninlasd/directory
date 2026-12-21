import { describe, expect, it } from 'vitest';
import { STORE_NAME_FORM, STORE_NAME_PERIODS, toStoreName } from '../../src/domain/storeName.ts';

// business-catalog spec, "Store name": the rules of an Instagram username, stored in small letters
// (add-store-slugs design D-1, D-2).

describe('toStoreName', () => {
  it.each(['coffe_cake', 'coffe.cake', 'pan2', '_dulce_', 'p', '2024', 'a.b.c', '__'])(
    'accepts %s as it is (scenario "Valid names")',
    (name) => {
      expect(toStoreName(name)).toBe(name);
    },
  );

  it('accepts 30 characters and refuses 31', () => {
    expect(toStoreName('a'.repeat(30))).toBe('a'.repeat(30));
    expect(toStoreName('a'.repeat(31))).toBeNull();
  });

  it.each([
    ['Coffe_Cake', 'coffe_cake'],
    ['PAN2', 'pan2'],
    ['Coffe.Cake', 'coffe.cake'],
  ])('turns %s into %s (scenario "Capital letters")', (input, stored) => {
    expect(toStoreName(input)).toBe(stored);
  });

  it.each([
    ['empty', ''],
    ['an accent', 'café'],
    ['an ñ', 'panaderia_ñ'],
    ['a capital with an accent', 'CAFÉ'],
    ['a space', 'coffe cake'],
    ['a surrounding space', ' coffe_cake'],
    ['a hyphen', 'coffe-cake'],
    ['another sign', 'coffe&cake'],
    ['a slash', 'coffe/cake'],
    ['a period at the start', '.coffe'],
    ['a period at the end', 'coffe.'],
    ['two periods together', 'coffe..cake'],
    ['only a period', '.'],
    ['a business id', '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10'],
    // U+212A KELVIN SIGN becomes an ASCII "k" with toLowerCase(); only A to Z count as capital letters.
    ['a letter that only looks like a capital K', '\u212Aafe'],
    ['a dotted capital I', '\u0130stanbul'],
  ])('refuses %s (scenario "Invalid names")', (_reason, name) => {
    expect(toStoreName(name)).toBeNull();
  });
});

// The database refuses what toStoreName refuses: migration 017 repeats these two patterns in its CHECK.
describe('the patterns of the CHECK', () => {
  function storedFormIsValid(name: string): boolean {
    return STORE_NAME_FORM.test(name) && !STORE_NAME_PERIODS.test(name);
  }

  it.each(['coffe_cake', 'coffe.cake', 'p', 'a'.repeat(30)])('accept %s', (name) => {
    expect(storedFormIsValid(name)).toBe(true);
  });

  it.each(['', 'Coffe_Cake', 'coffe-cake', '.coffe', 'coffe.', 'coffe..cake', 'a'.repeat(31), 'café'])(
    'refuse %s, including a capital letter',
    (name) => {
      expect(storedFormIsValid(name)).toBe(false);
    },
  );

  it('use only syntax PostgreSQL reads the same way: [.] for the period, no lookaround, no flags', () => {
    for (const pattern of [STORE_NAME_FORM, STORE_NAME_PERIODS]) {
      expect(pattern.flags).toBe('');
      expect(pattern.source).not.toMatch(/\\|\(\?/);
    }
  });
});
