import type Anthropic from '@anthropic-ai/sdk';
import type { AssistantRequest } from './assistantRequest.ts';

/**
 * The log line of a run (directory-assistant spec, "Assistant log line" and "Assistant privacy";
 * add-directory-assistant design D-20). It holds counts only, and never a text of the visitor, the model, or a tool.
 */

/** What a run counts while it goes on. */
export interface RunCounts {
  /** How many businesses were found before the first call to the model. */
  retrieved: number;
  /** How many times the model called each tool. */
  toolCalls: Record<string, number>;
  rounds: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface RunLog extends RunCounts {
  event: 'assistant_run';
  promptVersion: string;
  trigger: AssistantRequest['trigger'];
  durationMs: number;
  outcome: 'answer' | 'fallback' | 'error';
  /** Why the run did not answer, or `null` when it did. */
  reason: string | null;
}

export function createRunCounts(): RunCounts {
  return {
    retrieved: 0,
    toolCalls: {},
    rounds: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
}

/** Adds the tokens of one call to the model. */
export function countTokens(counts: RunCounts, usage: Anthropic.Usage): void {
  counts.inputTokens += usage.input_tokens;
  counts.outputTokens += usage.output_tokens;
  counts.cacheReadTokens += usage.cache_read_input_tokens ?? 0;
  counts.cacheWriteTokens += usage.cache_creation_input_tokens ?? 0;
}

/** A limit, or the model, stopped the run. Its message is the reason in the log line. */
export class RunStopped extends Error {}

/**
 * The reason in the log line. Of any other error, only its name and its HTTP status, since the message of a provider
 * may quote the question.
 */
export function reasonOf(error: unknown): string {
  if (error instanceof RunStopped) {
    return error.message;
  }
  if (!(error instanceof Error)) {
    return 'unknown';
  }
  return 'status' in error && typeof error.status === 'number' ? `${error.name} ${error.status}` : error.name;
}
