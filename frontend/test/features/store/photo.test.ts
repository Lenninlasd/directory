import { describe, expect, it } from 'vitest';
import { photoUrl } from '../../../src/features/store/photo.ts';

// directory spec, "Store page product photos"; add-product-photos design D-11. The name is invented.

describe('photoUrl', () => {
  it('gives the address of a stored photo on the site itself', () => {
    expect(photoUrl('c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg')).toBe(
      '/photos/c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg',
    );
  });
});
