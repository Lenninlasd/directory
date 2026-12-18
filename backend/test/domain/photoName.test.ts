import { describe, expect, it } from 'vitest';
import { isPhotoName, PHOTO_NAME, photoNameFor } from '../../src/domain/photoName.ts';

// business-catalog spec, "Photo upload"; add-product-photos design D-2.

/** The SHA-256 of the three bytes of "abc" (FIPS 180-2, appendix B.1). */
const ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const ABC = new TextEncoder().encode('abc');

describe('photoNameFor', () => {
  it.each([
    ['jpg', `${ABC_SHA256}.jpg`],
    ['webp', `${ABC_SHA256}.webp`],
  ] as const)('names known bytes by their SHA-256 and the format %s', (format, name) => {
    expect(photoNameFor(ABC, format)).toBe(name);
  });

  it('gives the same name to the same bytes, and another to other bytes', () => {
    expect(photoNameFor(new TextEncoder().encode('abc'), 'jpg')).toBe(photoNameFor(ABC, 'jpg'));
    expect(photoNameFor(new TextEncoder().encode('abd'), 'jpg')).not.toBe(photoNameFor(ABC, 'jpg'));
  });

  it('gives names of the stored form', () => {
    expect(isPhotoName(photoNameFor(ABC, 'webp'))).toBe(true);
  });
});

describe('isPhotoName', () => {
  it.each([`${ABC_SHA256}.jpg`, `${ABC_SHA256}.webp`])('accepts %s', (name) => {
    expect(isPhotoName(name)).toBe(true);
  });

  it.each([
    ['uppercase hexadecimal', `${ABC_SHA256.toUpperCase()}.jpg`],
    ['an uppercase extension', `${ABC_SHA256}.JPG`],
    ['63 characters', `${ABC_SHA256.slice(1)}.jpg`],
    ['65 characters', `${ABC_SHA256}0.jpg`],
    ['another extension', `${ABC_SHA256}.png`],
    ['jpeg spelled out', `${ABC_SHA256}.jpeg`],
    ['a path', `photos/${ABC_SHA256}.jpg`],
    ['a parent folder', `../${ABC_SHA256}.jpg`],
    ['any character for the dot', `${ABC_SHA256}xjpg`],
    ['a trailing line break', `${ABC_SHA256}.jpg\n`],
    ['an empty text', ''],
  ])('refuses %s', (_case, name) => {
    expect(isPhotoName(name)).toBe(false);
  });

  it.each([null, undefined, 12, {}])('refuses a value that is not text: %s', (value) => {
    expect(isPhotoName(value)).toBe(false);
  });
});

describe('PHOTO_NAME', () => {
  // The migrations repeat this pattern in their CHECK, and the migration test compares both (design D-10).
  it('is written without a backslash, so SQL reads it the same with any string setting', () => {
    expect(PHOTO_NAME.source).toBe('^[0-9a-f]{64}[.](jpg|webp)$');
    expect(PHOTO_NAME.flags).toBe('');
  });
});
