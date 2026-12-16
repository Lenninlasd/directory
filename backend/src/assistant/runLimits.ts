import type Anthropic from '@anthropic-ai/sdk';

/**
 * The limits of a run, as pure checks: the run keeps the counts, since its log line reports them too
 * (directory-assistant spec, "Run limits" and "Assistant tools"; add-directory-assistant design D-12 and D-16). The
 * starting values are those of the design, tuned from the eval.
 */

const MAX_QUERY_LENGTH = 100;
const MAX_ROUNDS = 4;
const MAX_TOOL_CALLS = 6;
const INPUT_TOKEN_BUDGET = 30_000;

/** Counted from the request's start. */
const TIME_BUDGET_MS = 25_000;
const MAX_CALL_TIMEOUT_MS = 20_000;
/** What a call leaves of the time budget, to send the retrieved cards. */
const TIME_FOR_CARDS_MS = 3_000;
/** With less than this left, no call to the model starts. */
const MIN_TIME_FOR_CALL_MS = 5_000;

/**
 * Whether a tool's `query`, already trimmed, has 1 to 100 characters. It is checked here because a strict tool's
 * schema may declare no length.
 */
export function isValidQuery(query: string): boolean {
  const length = [...query].length;
  return length >= 1 && length <= MAX_QUERY_LENGTH;
}

/**
 * Whether the run can make one more round with these tool calls, made together. If they do not all fit, none of them
 * runs.
 */
export function canRunRound(used: { rounds: number; toolCalls: number }, calls: number): boolean {
  return used.rounds < MAX_ROUNDS && used.toolCalls + calls <= MAX_TOOL_CALLS;
}

type InputUsage = Pick<
  Anthropic.Usage,
  'input_tokens' | 'cache_read_input_tokens' | 'cache_creation_input_tokens'
>;

/** All the input tokens of a call to the model. The API's `input_tokens` leaves out the cached ones. */
export function inputTokensOf(usage: InputUsage): number {
  return usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
}

/** Whether the calls of a run, added up, have reached its input-token budget. */
export function isOverInputTokenBudget(inputTokens: number): boolean {
  return inputTokens >= INPUT_TOKEN_BUDGET;
}

/**
 * How long a call to the model may take, in milliseconds, when it starts `elapsedMs` after the request, or `null`
 * when there is no time left to start one.
 */
export function modelCallTimeout(elapsedMs: number): number | null {
  const remainingMs = TIME_BUDGET_MS - elapsedMs;
  return remainingMs < MIN_TIME_FOR_CALL_MS ? null : Math.min(MAX_CALL_TIMEOUT_MS, remainingMs - TIME_FOR_CARDS_MS);
}
