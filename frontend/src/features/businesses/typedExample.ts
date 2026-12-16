// The steps of typing example questions one after another (directory spec, "Search", scenario "Example questions";
// add-directory-assistant design D-35).

const CHARACTER_MS = 60;
const COMPLETE_MS = 3000;

export interface TypedStep {
  /** Which question is being typed. */
  index: number;
  /** How many of its characters are shown. */
  length: number;
}

export const FIRST_STEP: TypedStep = { index: 0, length: 1 };

export function fullText(examples: readonly string[], step: TypedStep): string {
  return examples[step.index] ?? '';
}

export function typedText(examples: readonly string[], step: TypedStep): string {
  return fullText(examples, step).slice(0, step.length);
}

function isComplete(examples: readonly string[], step: TypedStep): boolean {
  return step.length >= fullText(examples, step).length;
}

/** One more character, or the first one of the next question. The first question follows the last. */
export function nextStep(examples: readonly string[], step: TypedStep): TypedStep {
  return isComplete(examples, step)
    ? { index: (step.index + 1) % examples.length, length: 1 }
    : { index: step.index, length: step.length + 1 };
}

/** How long a step stays, in milliseconds. */
export function stepDuration(examples: readonly string[], step: TypedStep): number {
  return isComplete(examples, step) ? COMPLETE_MS : CHARACTER_MS;
}
