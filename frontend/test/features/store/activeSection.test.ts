import { describe, expect, it } from 'vitest';
import { activeSection } from '../../../src/features/store/activeSection.ts';

// directory spec, "Store page category bar", scenario "Reading"; add-store-page design D-10.
describe('activeSection', () => {
  it('marks the first section while no heading has reached the line', () => {
    expect(activeSection([300, 900, 1500], 120)).toBe(0);
  });

  it('marks the last section whose heading is at or above the line', () => {
    expect(activeSection([-800, -200, 60, 700], 120)).toBe(2);
  });

  it('counts a heading exactly at the line', () => {
    expect(activeSection([-400, 120, 600], 120)).toBe(1);
  });

  it('marks the last section once every heading has passed the line', () => {
    expect(activeSection([-1500, -900, -300], 120)).toBe(2);
  });

  it('marks the first section when there is no heading', () => {
    expect(activeSection([], 120)).toBe(0);
  });
});
