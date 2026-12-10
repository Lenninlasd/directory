import type Anthropic from '@anthropic-ai/sdk';
import type { AssistantRequest } from './assistantRequest.ts';
import { runTool, type ToolDependencies } from './assistantTools.ts';
import { buildCards, type Card, type FindCardRows } from './cards.ts';
import { createCitationFilter } from './citationFilter.ts';
import { buildModelRequest, buildQuestionMessage } from './modelRequest.ts';
import { createReferences, type References } from './references.ts';
import { retrieve, type RetrievedBusiness } from './retrieval.ts';
import { canRunRound, modelCallTimeout } from './runLimits.ts';

/**
 * A run of the assistant, from the question to its final event (directory-assistant spec, "Assistant stream";
 * add-directory-assistant design D-10, D-11, and D-16).
 */

/** One line of the stream. */
export type AssistantEvent =
  /** A tool started. */
  | { type: 'status'; activity: 'searching' | 'checking_hours' | 'reading_business' }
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
export interface AssistantDependencies extends ToolDependencies {
  findCardRows: FindCardRows;
  streamModel: StreamModel;
}

const ERROR_EVENT: AssistantEvent = { type: 'error', error: 'assistant_unavailable' };

/** What the visitor is told while a tool runs. */
function statusEvent({ name, input }: Anthropic.ToolUseBlock): AssistantEvent {
  if (name === 'get_business') {
    return { type: 'status', activity: 'reading_business' };
  }
  // A product search has no `openNow`.
  const { openNow } = input as { openNow?: unknown };
  return { type: 'status', activity: openNow === true ? 'checking_hours' : 'searching' };
}

/** Runs the tools that the model called, together, and returns the message with all their results. */
async function runTools(
  calls: readonly Anthropic.ToolUseBlock[],
  references: References,
  dependencies: AssistantDependencies,
  emit: EmitEvent,
): Promise<Anthropic.MessageParam> {
  const content = await Promise.all(
    calls.map(async (call): Promise<Anthropic.ToolResultBlockParam> => {
      emit(statusEvent(call));
      const result = await runTool(call, references, dependencies);
      return { type: 'tool_result', tool_use_id: call.id, content: result.content, is_error: result.isError };
    }),
  );
  return { role: 'user', content };
}

/**
 * Asks the model, running the tools it calls until it answers. It sends the text as it arrives, and returns the final
 * event. It throws if there is no full answer.
 */
async function answer(
  question: string,
  retrieved: readonly RetrievedBusiness[],
  startedAt: number,
  dependencies: AssistantDependencies,
  emit: EmitEvent,
): Promise<AssistantEvent> {
  const references = createReferences();
  const citationFilter = createCitationFilter(references);
  const emitText = (text: string) => {
    if (text !== '') {
      emit({ type: 'text', text });
    }
  };

  const callModel = (messages: Anthropic.MessageParam[]) => {
    const timeout = modelCallTimeout(dependencies.now().getTime() - startedAt);
    if (timeout === null) {
      throw new Error('There is no time left to call the model');
    }
    return dependencies.streamModel(buildModelRequest(messages), {
      timeout,
      onText: (delta) => emitText(citationFilter.push(delta)),
    });
  };

  let messages = [buildQuestionMessage(question, retrieved, references)];
  let message = await callModel(messages);
  let used = { rounds: 0, toolCalls: 0 };
  while (message.stop_reason === 'tool_use') {
    const calls = message.content.filter((block) => block.type === 'tool_use');
    if (!canRunRound(used, calls.length)) {
      throw new Error('The model called too many tools');
    }
    used = { rounds: used.rounds + 1, toolCalls: used.toolCalls + calls.length };
    const results = await runTools(calls, references, dependencies, emit);
    messages = [...messages, { role: 'assistant', content: message.content }, results];
    message = await callModel(messages);
  }
  if (message.stop_reason !== 'end_turn') {
    throw new Error(`The model stopped with ${String(message.stop_reason)}`);
  }
  emitText(citationFilter.flush());
  return { type: 'answer', cards: await buildCards(citationFilter.citations(), dependencies.findCardRows) };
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
    finalEvent = await answer(question, retrieved, startedAt, dependencies, emit);
  } catch {
    // Voyage AI, the database, or the model failed. With nothing retrieved yet, this is the error.
    finalEvent = await cannotAnswer(retrieved, dependencies.findCardRows).catch(() => ERROR_EVENT);
  }
  emit(finalEvent);
}
