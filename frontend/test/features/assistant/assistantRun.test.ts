import { describe, expect, it } from 'vitest';
import type { AssistantEvent } from '../../../src/api/assistant.ts';
import { applyEvent, EMPTY_RUN } from '../../../src/features/assistant/assistantRun.ts';
import { card } from './assistantFixtures.ts';

const run = (...events: AssistantEvent[]) => events.reduce(applyEvent, EMPTY_RUN);

// directory-assistant spec, "Assistant section", scenario "States".
describe('applyEvent', () => {
  it('starts searching, with no text', () => {
    expect(EMPTY_RUN).toEqual({ activity: 'searching', text: '', final: null });
  });

  it('sets the activity on a status', () => {
    expect(run({ type: 'status', activity: 'checking_hours' })).toEqual({ ...EMPTY_RUN, activity: 'checking_hours' });
  });

  it('appends each text', () => {
    expect(run({ type: 'text', text: 'Pizza Nostra ' }, { type: 'text', text: 'vende.' }).text).toBe('Pizza Nostra vende.');
  });

  it('keeps the text and adds the cards on an answer', () => {
    const answer: AssistantEvent = { type: 'answer', cards: [card()] };

    expect(run({ type: 'text', text: 'Hola' }, answer)).toEqual({ activity: 'searching', text: 'Hola', final: answer });
  });

  it('drops the text on a fallback', () => {
    const fallback: AssistantEvent = { type: 'fallback', cards: [card()] };

    expect(run({ type: 'text', text: 'Hola' }, fallback)).toEqual({ activity: 'searching', text: '', final: fallback });
  });

  it('never changes the run it receives', () => {
    run({ type: 'text', text: 'Hola' }, { type: 'answer', cards: [] });

    expect(EMPTY_RUN).toEqual({ activity: 'searching', text: '', final: null });
  });
});
