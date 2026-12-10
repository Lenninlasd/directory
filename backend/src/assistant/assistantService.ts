import type Anthropic from '@anthropic-ai/sdk';
import type { AssistantRequest } from './assistantRequest.ts';
import type { ToolDependencies } from './assistantTools.ts';
import { buildCards, type Card, type FindCardRows } from './cards.ts';
import { createCitationFilter } from './citationFilter.ts';
import { buildModelRequest, buildQuestionMessage } from './modelRequest.ts';
import { createReferences } from './references.ts';
import { retrieve, type RetrievalDependencies, type RetrievedBusiness } from './retrieval.ts';
import { modelCallTimeout } from './runLimits.ts';

/**
 * A run of the assistant, from the question to its final event (directory-assistant spec, "Assistant stream";
 * add-directory-assistant design D-10 and D-11).
 */

/** One line of the stream. */
export type AssistantEvent =
  /** The next part of the answer's text. */
  | { type: 'text'; text: string }
  /** Final: the run answered, with the cards of the businesses it cites. */
  | { type: 'answer'; cards: Card[] }
  /** Final: the assistant could not answer, with the cards of what was retrieved. */
  | { type: 'fallback'; cards: Card[] }
  /** Final: the run failed and there is nothing to show. */
  | { type: 'error'; error: 'assistant_unavailable' };

export type EmitEvent = (event: AssistantEvent) => void;

/** Makes one call to the model, passes on its text as it is written, and returns its whole message. */
export type StreamModel = (
  request: Anthropic.MessageStreamParams,
  options: { timeout: number; onText: (delta: string) => void },
) => Promise<Anthropic.Message>;

/** What a run needs from outside, already connected to the database, to Voyage AI, and to Anthropic. */
export interface AssistantDependencies extends RetrievalDependencies, Pick<ToolDependencies, 'now'> {
  findCardRows: FindCardRows;
  streamModel: StreamModel;
}

const ERROR_EVENT: AssistantEvent = { type: 'error', error: 'assistant_unavailable' };

/** Asks the model, sends its text as it arrives, and returns the final event. It throws if there is no full answer. */
async function answer(
  question: string,
  retrieved: readonly RetrievedBusiness[],
  timeout: number | null,
  { streamModel, findCardRows }: AssistantDependencies,
  emit: EmitEvent,
): Promise<AssistantEvent> {
  if (timeout === null) {
    throw new Error('There is no time left to call the model');
  }
  const references = createReferences();
  const citationFilter = createCitationFilter(references);
  const emitText = (text: string) => {
    if (text !== '') {
      emit({ type: 'text', text });
    }
  };

  const request = buildModelRequest([buildQuestionMessage(question, retrieved, references)]);
  const message = await streamModel(request, {
    timeout,
    onText: (delta) => emitText(citationFilter.push(delta)),
  });
  if (message.stop_reason !== 'end_turn') {
    throw new Error(`The model stopped with ${String(message.stop_reason)}`);
  }
  emitText(citationFilter.flush());
  return { type: 'answer', cards: await buildCards(citationFilter.citations(), findCardRows) };
}

/** The final event of a run that could not answer: the cards of what was retrieved, or the error without any. */
async function cannotAnswer(
  retrieved: readonly RetrievedBusiness[],
  findCardRows: FindCardRows,
): Promise<AssistantEvent> {
  const targets = retrieved.map(({ business, product }) => ({ businessId: business.id, product }));
  const cards = await buildCards(targets, findCardRows);
  return cards.length === 0 ? ERROR_EVENT : { type: 'fallback', cards };
}

/** Finds what is related to the question, has the model answer from it, and always ends with one final event. */
export async function runAssistant(
  { question }: AssistantRequest,
  dependencies: AssistantDependencies,
  emit: EmitEvent,
): Promise<void> {
  const startedAt = dependencies.now().getTime();
  let retrieved: RetrievedBusiness[] = [];
  let finalEvent: AssistantEvent;
  try {
    retrieved = await retrieve(question, dependencies);
    const timeout = modelCallTimeout(dependencies.now().getTime() - startedAt);
    finalEvent = await answer(question, retrieved, timeout, dependencies, emit);
  } catch {
    // Voyage AI, the database, or the model failed. With nothing retrieved yet, this is the error.
    finalEvent = await cannotAnswer(retrieved, dependencies.findCardRows).catch(() => ERROR_EVENT);
  }
  emit(finalEvent);
}
