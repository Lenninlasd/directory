import { describe, expect, it } from 'vitest';
import { parseAssistantRequest } from '../../src/assistant/assistantRequest.ts';

// directory-assistant spec, "Assistant route".

function body(changes: object = {}): string {
  return JSON.stringify({ messages: [{ role: 'user', content: 'pizza hawaiana' }], trigger: 'enter', ...changes });
}

function bodyAsking(content: unknown): string {
  return body({ messages: [{ role: 'user', content }] });
}

describe('parseAssistantRequest', () => {
  it.each(['pause', 'enter'])('reads a question started by "%s"', (trigger) => {
    expect(parseAssistantRequest(body({ trigger }))).toEqual({ question: 'pizza hawaiana', trigger });
  });

  it('trims the question', () => {
    expect(parseAssistantRequest(bodyAsking('  ¿pizza?\n'))?.question).toBe('¿pizza?');
  });

  it.each([
    ['3 characters', 'pan'],
    ['300 characters', 'a'.repeat(300)],
    ['300 characters, counting an emoji as one', '🍕'.repeat(300)],
    ['300 characters after trimming', ` ${'a'.repeat(300)} `],
  ])('accepts a question of %s', (_case, question) => {
    expect(parseAssistantRequest(bodyAsking(question))).not.toBeNull();
  });

  it.each([
    ['an empty body', ''],
    ['a body that is not JSON', 'pizza'],
    ['a body that is not an object', '[]'],
    ['no messages', JSON.stringify({ trigger: 'enter' })],
    ['an empty list of messages', body({ messages: [] })],
    [
      'two messages',
      body({
        messages: [
          { role: 'user', content: 'pizza' },
          { role: 'user', content: 'hawaiana' },
        ],
      }),
    ],
    ['a message of another role', body({ messages: [{ role: 'assistant', content: 'pizza' }] })],
    ['a message with another field', body({ messages: [{ role: 'user', content: 'pizza', name: 'Ana' }] })],
    ['a question that is not text', bodyAsking(['pizza'])],
    ['a question of 2 characters after trimming', bodyAsking('  pa  ')],
    ['a question of 301 characters', bodyAsking('a'.repeat(301))],
    ['no trigger', body({ trigger: undefined })],
    ['an unknown trigger', body({ trigger: 'click' })],
    ['another field', body({ category: 'Barbería' })],
  ])('refuses %s', (_case, text) => {
    expect(parseAssistantRequest(text)).toBeNull();
  });
});
