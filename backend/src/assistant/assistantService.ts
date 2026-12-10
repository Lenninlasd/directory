import type Anthropic from '@anthropic-ai/sdk';
import { ASSISTANT_PROMPT_VERSION } from './assistantPrompt.ts';
import type { AssistantRequest } from './assistantRequest.ts';
import { runTool, type ToolDependencies } from './assistantTools.ts';
import { buildCards, type Card, type FindCardRows } from './cards.ts';
import { createCitationFilter } from './citationFilter.ts';
import { buildModelRequest, buildQuestionMessage } from './modelRequest.ts';
import { createReferences, type References } from './references.ts';
import { retrieve, type RetrievedBusiness } from './retrieval.ts';
import { canRunRound, inputTokensOf, isOverInputTokenBudget, modelCallTimeout } from './runLimits.ts';
import { countTokens, createRunCounts, reasonOf, RunStopped, type RunCounts, type RunLog } from './runLog.ts';

/**
 * A run of the assistant, from the question to its final event (directory-assistant spec, "Assistant stream";
 * add-directory-assistant design D-10, D-11, D-16, and D-20).
 */

/** The last line of the stream. */
type FinalEvent =
  /** The run answered, with the cards of the businesses it cites. */
  | { type: 'answer'; cards: Card[] }
  /** The assistant could not answer, with the cards of what was retrieved. */
  | { type: 'fallback'; cards: Card[] }
  /** The run failed and there is nothing to show. */
  | { type: 'error'; error: 'assistant_unavailable' };

/** One line of the stream. */
export type AssistantEvent =
  /** A tool started. */
  | { type: 'status'; activity: 'searching' | 'checking_hours' | 'reading_business' }
  /** The next part of the answer's text. */
  | { type: 'text'; text: string }
  | FinalEvent;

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
  /** Whether the visitor left, so nobody reads the stream any more. */
  isClosed(): boolean;
  log(line: RunLog): void;
}

const ERROR_EVENT: FinalEvent = { type: 'error', error: 'assistant_unavailable' };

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
  counts: RunCounts,
  dependencies: AssistantDependencies,
  emit: EmitEvent,
): Promise<FinalEvent> {
  const references = createReferences();
  const citationFilter = createCitationFilter(references);
  const emitText = (text: string) => {
    if (text !== '') {
      emit({ type: 'text', text });
    }
  };

  let inputTokens = 0;
  const callModel = async (messages: Anthropic.MessageParam[]) => {
    if (dependencies.isClosed()) {
      throw new RunStopped('visitor_left');
    }
    const timeout = modelCallTimeout(dependencies.now().getTime() - startedAt);
    if (timeout === null) {
      throw new RunStopped('time_budget');
    }
    const message = await dependencies.streamModel(buildModelRequest(messages), {
      timeout,
      onText: (delta) => emitText(citationFilter.push(delta)),
    });
    inputTokens += inputTokensOf(message.usage);
    countTokens(counts, message.usage);
    return message;
  };

  let messages = [buildQuestionMessage(question, retrieved, references)];
  let message = await callModel(messages);
  let toolCalls = 0;
  while (message.stop_reason === 'tool_use') {
    const calls = message.content.filter((block) => block.type === 'tool_use');
    if (isOverInputTokenBudget(inputTokens)) {
      throw new RunStopped('input_token_budget');
    }
    if (!canRunRound({ rounds: counts.rounds, toolCalls }, calls.length)) {
      throw new RunStopped('tool_limit');
    }
    counts.rounds += 1;
    toolCalls += calls.length;
    for (const { name } of calls) {
      counts.toolCalls[name] = (counts.toolCalls[name] ?? 0) + 1;
    }
    const results = await runTools(calls, references, dependencies, emit);
    messages = [...messages, { role: 'assistant', content: message.content }, results];
    message = await callModel(messages);
  }
  if (message.stop_reason !== 'end_turn') {
    throw new RunStopped(String(message.stop_reason));
  }
  emitText(citationFilter.flush());
  return { type: 'answer', cards: await buildCards(citationFilter.citations(), dependencies.findCardRows) };
}

/** The final event of a run that could not answer: the cards of what was retrieved, or the error without any. */
async function cannotAnswer(
  retrieved: readonly RetrievedBusiness[],
  findCardRows: FindCardRows,
): Promise<FinalEvent> {
  const targets = retrieved.map(({ business, product }) => ({ businessId: business.id, product }));
  const cards = await buildCards(targets, findCardRows);
  return cards.length === 0 ? ERROR_EVENT : { type: 'fallback', cards };
}

/**
 * Finds what is related to the question, and has the model answer from it. It always ends with one final event and one
 * log line.
 */
export async function runAssistant(
  { question, trigger }: AssistantRequest,
  dependencies: AssistantDependencies,
  emit: EmitEvent,
): Promise<void> {
  const startedAt = dependencies.now().getTime();
  const counts = createRunCounts();
  let retrieved: RetrievedBusiness[] = [];
  let finalEvent: FinalEvent;
  let reason: string | null = null;
  try {
    retrieved = await retrieve(question, dependencies);
    counts.retrieved = retrieved.length;
    finalEvent = await answer(question, retrieved, startedAt, counts, dependencies, emit);
  } catch (error) {
    // A limit stopped the run, or Voyage AI, the database, or the model failed. With nothing retrieved yet, this is
    // the error.
    reason = dependencies.isClosed() ? 'visitor_left' : reasonOf(error);
    finalEvent = await cannotAnswer(retrieved, dependencies.findCardRows).catch(() => ERROR_EVENT);
  }
  dependencies.log({
    event: 'assistant_run',
    promptVersion: ASSISTANT_PROMPT_VERSION,
    trigger,
    ...counts,
    durationMs: dependencies.now().getTime() - startedAt,
    outcome: finalEvent.type,
    reason,
  });
  emit(finalEvent);
}
