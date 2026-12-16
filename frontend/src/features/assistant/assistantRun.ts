import type { AssistantActivity, AssistantEvent } from '../../api/assistant.ts';

/** What the visitor sees of a run, built from its events (directory-assistant spec, "Assistant section"). */
export interface AssistantRun {
  activity: AssistantActivity;
  /** The answer so far. */
  text: string;
  /** The final event, or `null` while the run goes on. */
  final: Extract<AssistantEvent, { cards: unknown }> | null;
}

/** A run before its first event: it starts by searching the directory. */
export const EMPTY_RUN: AssistantRun = { activity: 'searching', text: '', final: null };

/** The run after one more event. */
export function applyEvent(run: AssistantRun, event: AssistantEvent): AssistantRun {
  switch (event.type) {
    case 'status':
      return { ...run, activity: event.activity };
    case 'text':
      return { ...run, text: run.text + event.text };
    case 'answer':
      return { ...run, final: event };
    case 'fallback':
      // The text's citations were never checked, so it is not shown.
      return { ...run, text: '', final: event };
  }
}
