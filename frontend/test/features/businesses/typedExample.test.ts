import { describe, expect, it } from 'vitest';
import { FIRST_STEP, nextStep, stepDuration, typedText, type TypedStep } from '../../../src/features/businesses/typedExample.ts';

const EXAMPLES = ['¿Qué?', '¿Ya?'];

// directory spec, "Search", scenario "Example questions"; add-directory-assistant design D-35.
describe('typedExample', () => {
  it('types one more character per step, and starts again after the last question', () => {
    const shown: string[] = [];
    let step: TypedStep = FIRST_STEP;
    for (let count = 0; count < 10; count += 1) {
      shown.push(typedText(EXAMPLES, step));
      step = nextStep(EXAMPLES, step);
    }

    expect(shown).toEqual(['¿', '¿Q', '¿Qu', '¿Qué', '¿Qué?', '¿', '¿Y', '¿Ya', '¿Ya?', '¿']);
  });

  it('keeps a complete question for 3 seconds and a partial one for 60 ms', () => {
    expect(stepDuration(EXAMPLES, { index: 0, length: 4 })).toBe(60);
    expect(stepDuration(EXAMPLES, { index: 0, length: 5 })).toBe(3000);
    expect(stepDuration(EXAMPLES, { index: 1, length: 4 })).toBe(3000);
  });
});
