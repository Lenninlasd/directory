import type { AssistantRequest } from './assistantRequest.ts';
import { buildCards, type Card, type FindCardRows } from './cards.ts';
import { retrieve, type RetrievalDependencies, type RetrievedBusiness } from './retrieval.ts';

/**
 * A run of the assistant, from the question to its final event (directory-assistant spec, "Assistant stream";
 * add-directory-assistant design D-10).
 */

/** One line of the stream. */
export type AssistantEvent =
  /** Final: the assistant could not answer, with the cards of what was retrieved. */
  | { type: 'fallback'; cards: Card[] }
  /** Final: the run failed and there is nothing to show. */
  | { type: 'error'; error: 'assistant_unavailable' };

/** What a run needs from outside, already connected to the database and to Voyage AI. */
export interface AssistantDependencies extends RetrievalDependencies {
  findCardRows: FindCardRows;
}

const ERROR_EVENT: AssistantEvent = { type: 'error', error: 'assistant_unavailable' };

/** The final event of a run that could not answer: the cards of what was retrieved, or the error without any. */
async function cannotAnswer(
  retrieved: readonly RetrievedBusiness[],
  findCardRows: FindCardRows,
): Promise<AssistantEvent> {
  const targets = retrieved.map(({ business, product }) => ({ businessId: business.id, product }));
  const cards = await buildCards(targets, findCardRows);
  return cards.length === 0 ? ERROR_EVENT : { type: 'fallback', cards };
}

/**
 * Finds the businesses and products related to the question, and sends one final event. No model is called yet, so
 * every run ends as one whose model failed.
 */
export async function runAssistant(
  { question }: AssistantRequest,
  dependencies: AssistantDependencies,
  emit: (event: AssistantEvent) => void,
): Promise<void> {
  let finalEvent: AssistantEvent;
  try {
    finalEvent = await cannotAnswer(await retrieve(question, dependencies), dependencies.findCardRows);
  } catch {
    // Voyage AI or the database failed ("Assistant failures").
    finalEvent = ERROR_EVENT;
  }
  emit(finalEvent);
}
