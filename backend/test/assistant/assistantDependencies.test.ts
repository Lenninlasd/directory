import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAssistantDependencies } from '../../src/assistant/assistantDependencies.ts';
import { buildModelRequest } from '../../src/assistant/modelRequest.ts';

// add-directory-assistant design D-11 and D-21. No test reaches the network.

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The dependencies of a run, over a network where no answer ever comes. */
function setUp() {
  const fetch = vi.fn(
    (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  );
  vi.stubGlobal('fetch', fetch);
  const visitor = new AbortController();
  const connections = { execute: async () => [], voyageApiKey: 'test-key', anthropicApiKey: 'test-key' };
  const dependencies = createAssistantDependencies(connections, visitor.signal);
  const callModel = (timeout: number) =>
    dependencies.streamModel(buildModelRequest([{ role: 'user', content: 'pizza' }]), { timeout, onText: () => {} });
  return { dependencies, visitor, fetch, callModel };
}

describe('the dependencies of a run', () => {
  it('know whether the visitor left', () => {
    const { dependencies, visitor } = setUp();

    expect(dependencies.isClosed()).toBe(false);
    visitor.abort();
    expect(dependencies.isClosed()).toBe(true);
  });

  it('end a call to the model when the visitor leaves', async () => {
    const { visitor, fetch, callModel } = setUp();

    const call = callModel(60_000);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    visitor.abort();

    await expect(call).rejects.toThrow();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('end a call to the model at its timeout', async () => {
    await expect(setUp().callModel(20)).rejects.toThrow();
  });
});
