import { describe, expect, it } from 'vitest';
import {
  canRunRound,
  inputTokensOf,
  isOverInputTokenBudget,
  isValidQuery,
  modelCallTimeout,
} from '../../src/assistant/runLimits.ts';

// directory-assistant spec, "Run limits" and "Assistant tools"; add-directory-assistant design D-12 and D-16.

describe('a round of tool calls', () => {
  it.each([
    ['the first round', { rounds: 0, toolCalls: 0 }, 1],
    ['6 calls together in the first round', { rounds: 0, toolCalls: 0 }, 6],
    ['a fourth round', { rounds: 3, toolCalls: 3 }, 1],
    ['a sixth call', { rounds: 1, toolCalls: 5 }, 1],
    ['a fourth round that reaches 6 calls', { rounds: 3, toolCalls: 4 }, 2],
  ])('runs for %s', (_case, used, calls) => {
    expect(canRunRound(used, calls)).toBe(true);
  });

  it.each([
    ['a fifth round', { rounds: 4, toolCalls: 4 }, 1],
    ['a seventh call', { rounds: 2, toolCalls: 6 }, 1],
    ['3 calls together after 5 calls, so none of them runs', { rounds: 2, toolCalls: 5 }, 3],
    ['7 calls together in the first round', { rounds: 0, toolCalls: 0 }, 7],
  ])('is refused for %s', (_case, used, calls) => {
    expect(canRunRound(used, calls)).toBe(false);
  });
});

describe('the input-token budget', () => {
  it('counts the input, cache-read, and cache-write tokens of a call', () => {
    expect(
      inputTokensOf({ input_tokens: 100, cache_read_input_tokens: 2_000, cache_creation_input_tokens: 30_000 }),
    ).toBe(32_100);
  });

  it('counts the tokens the API leaves as null as zero', () => {
    expect(inputTokensOf({ input_tokens: 100, cache_read_input_tokens: null, cache_creation_input_tokens: null })).toBe(
      100,
    );
  });

  it.each([
    [0, false],
    [29_999, false],
    [30_000, true],
    [45_000, true],
  ])('with %i tokens is reached: %s', (inputTokens, reached) => {
    expect(isOverInputTokenBudget(inputTokens)).toBe(reached);
  });
});

describe('the timeout of a call to the model', () => {
  // The time budget is 25 seconds from the request's start.
  it.each([
    ['20 s at the start', 0, 20_000],
    ['20 s while more than 23 s are left', 1_500, 20_000],
    ['20 s with exactly 23 s left', 2_000, 20_000],
    ['3 s less than the time left, to send the cards', 10_000, 12_000],
    ['2 s with exactly 5 s left', 20_000, 2_000],
  ])('is %s', (_case, elapsedMs, timeoutMs) => {
    expect(modelCallTimeout(elapsedMs)).toBe(timeoutMs);
  });

  it.each([20_001, 24_000, 25_000, 60_000])('does not exist after %i ms: no call starts with less than 5 s left', (elapsedMs) => {
    expect(modelCallTimeout(elapsedMs)).toBeNull();
  });
});

describe('the length of a query', () => {
  it.each([
    ['one character', 'a', true],
    ['100 characters', 'a'.repeat(100), true],
    ['100 characters that JavaScript stores as two each', '🍕'.repeat(100), true],
    ['no characters', '', false],
    ['101 characters', 'a'.repeat(101), false],
  ])('%s', (_case, query, valid) => {
    expect(isValidQuery(query)).toBe(valid);
  });
});
