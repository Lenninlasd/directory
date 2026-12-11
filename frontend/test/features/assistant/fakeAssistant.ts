import { vi } from 'vitest';
import { streamAssistant, type AssistantCardData, type AssistantEvent, type AssistantRequest } from '../../../src/api/assistant.ts';

/** A run that a test drives by hand. */
export interface FakeRun {
  request: AssistantRequest;
  signal: AbortSignal;
  emit: (event: AssistantEvent) => void;
  /** Sends the final answer and ends the stream. */
  answer: (text: string, cards?: AssistantCardData[]) => void;
  /** Ends the run as `streamAssistant` does after an error. */
  fail: () => void;
}

/** Makes the mocked `streamAssistant` start a fake run on each call, and returns the runs started, in order. */
export function fakeAssistant(): FakeRun[] {
  const runs: FakeRun[] = [];
  vi.mocked(streamAssistant).mockImplementation(async function* (request, signal) {
    let controller: ReadableStreamDefaultController<AssistantEvent> | undefined;
    const reader = new ReadableStream<AssistantEvent>({
      start: (streamController) => {
        controller = streamController;
      },
    }).getReader();
    const emit = (event: AssistantEvent) => controller?.enqueue(event);
    runs.push({
      request,
      signal,
      emit,
      answer: (text, cards = []) => {
        emit({ type: 'text', text });
        emit({ type: 'answer', cards });
        controller?.close();
      },
      fail: () => controller?.error(new Error('assistant_unavailable')),
    });
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return;
      }
      yield value;
    }
  });
  return runs;
}
