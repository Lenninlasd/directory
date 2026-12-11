import type { ReactNode } from 'react';
import { focusManager, onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { streamAssistant } from '../../../src/api/assistant.ts';
import { EMPTY_RUN } from '../../../src/features/assistant/assistantRun.ts';
import { useAssistant } from '../../../src/features/assistant/useAssistant.ts';
import { createQueryClient } from '../../../src/queryClient.ts';
import { fakeAssistant, type FakeRun } from './fakeAssistant.ts';

vi.mock('../../../src/api/assistant.ts', () => ({ streamAssistant: vi.fn() }));

const TWO_MINUTES = 120_000;

let runs: FakeRun[];

beforeEach(() => {
  vi.useFakeTimers();
  runs = fakeAssistant();
});

afterEach(() => {
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  vi.mocked(streamAssistant).mockReset();
  vi.useRealTimers();
});

/** Lets this much time pass, then lets the queries and React settle. */
async function wait(milliseconds = 0) {
  await act(() => vi.advanceTimersByTimeAsync(milliseconds));
}

/** The hook with a search field: `type` and `enter` do what the visitor does there. */
function renderAssistant() {
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result, rerender, unmount } = renderHook((searchText: string) => useAssistant(searchText), {
    wrapper,
    initialProps: '',
  });
  return {
    shown: () => ({ run: result.current.run, isError: result.current.isError }),
    type: (text: string) => {
      act(() => result.current.onTextChange(text));
      rerender(text);
    },
    enter: async () => {
      act(() => result.current.onEnter());
      await wait();
    },
    unmount,
  };
}

/** The run at `index`, once it has started. */
function started(index: number): FakeRun {
  const run = runs[index];
  if (run === undefined) {
    throw new Error(`Run ${index} has not started`);
  }
  return run;
}

// directory-assistant spec, "Assistant runs"; add-directory-assistant design D-28.
describe('useAssistant: the pause', () => {
  it('starts one run 750 ms after the last change, with the trigger "pause" and nothing else', async () => {
    const { type, shown } = renderAssistant();

    type('piz');
    await wait(749);
    type('pizza');
    await wait(749);
    expect(runs).toHaveLength(0);
    expect(shown()).toEqual({ run: null, isError: false });

    await wait(1);
    expect(runs).toHaveLength(1);
    expect(started(0).request).toEqual({ question: 'pizza', trigger: 'pause' });
    expect(shown()).toEqual({ run: EMPTY_RUN, isError: false });

    await wait(5000);
    expect(runs).toHaveLength(1);
  });

  it.each(['', ' pi ', '¿pi?'])('starts none for "%s", whose key has under 3 characters', async (text) => {
    const { type, enter } = renderAssistant();

    type(text);
    await wait(1000);
    await enter();

    expect(runs).toHaveLength(0);
  });

  it('starts none after the directory unmounts', async () => {
    const { type, unmount } = renderAssistant();

    type('pizza');
    unmount();
    await wait(1000);

    expect(runs).toHaveLength(0);
  });
});

describe('useAssistant: Enter', () => {
  it('starts a run at once, and no second one 750 ms later', async () => {
    const { type, enter } = renderAssistant();

    type('¿Pizza hawaiana?');
    await enter();
    expect(runs).toHaveLength(1);
    expect(started(0).request).toEqual({ question: '¿Pizza hawaiana?', trigger: 'enter' });

    await wait(1000);
    expect(runs).toHaveLength(1);
  });

  it('starts none while the run is in progress, nor after it answered', async () => {
    const { type, enter, shown } = renderAssistant();
    type('pizza');
    await enter();

    await enter();
    started(0).answer('Pizza Nostra.');
    await wait();
    await enter();

    expect(runs).toHaveLength(1);
    expect(shown().run?.text).toBe('Pizza Nostra.');
  });

  it('starts exactly one after a failure', async () => {
    const { type, enter, shown } = renderAssistant();
    type('pizza');
    await wait(750);
    started(0).emit({ type: 'text', text: 'Pizza' });
    started(0).fail();
    await wait();
    expect(shown().isError).toBe(true);

    await enter();
    expect(runs).toHaveLength(2);
    expect(started(1).request.trigger).toBe('enter');
    expect(shown()).toEqual({ run: EMPTY_RUN, isError: false });

    await wait(1000);
    expect(runs).toHaveLength(2);
  });

  it('clears the pending pause, so a failure right after it is not asked again 750 ms later', async () => {
    const { type, enter } = renderAssistant();
    type('pizza');
    await wait(750);
    started(0).fail();
    await wait();

    type('pizza ');
    await enter();
    started(1).fail();
    await wait(1000);

    expect(runs).toHaveLength(2);
  });
});

describe('useAssistant: what it shows', () => {
  it('shows the run as it streams', async () => {
    const { type, enter, shown } = renderAssistant();
    type('pizza');
    await enter();

    started(0).emit({ type: 'status', activity: 'checking_hours' });
    await wait();
    expect(shown().run).toEqual({ ...EMPTY_RUN, activity: 'checking_hours' });

    started(0).answer('Pizza Nostra.');
    await wait();
    expect(shown().run).toEqual({
      activity: 'checking_hours',
      text: 'Pizza Nostra.',
      final: { type: 'answer', cards: [] },
    });
  });

  it('shows nothing for another text, until it is asked', async () => {
    const { type, enter, shown } = renderAssistant();
    type('pizza');
    await enter();
    started(0).answer('Pizza Nostra.');
    await wait();

    type('pizzas');
    expect(shown()).toEqual({ run: null, isError: false });

    type('');
    expect(shown()).toEqual({ run: null, isError: false });
  });

  it('shares one run between two texts with the same key', async () => {
    const { type, enter, shown } = renderAssistant();
    type('¿Pizza hawaiana?');
    await enter();
    started(0).answer('Pizza Nostra.');
    await wait();

    type('pizza  hawaiana');
    expect(shown().run?.text).toBe('Pizza Nostra.');

    await wait(1000);
    expect(runs).toHaveLength(1);
  });
});

describe('useAssistant: reuse', () => {
  it('shows an answer of less than 2 minutes ago with no request, and asks again after that', async () => {
    const { type, enter, shown } = renderAssistant();
    type('pizza');
    await enter();
    started(0).answer('Pizza Nostra.');
    await wait();
    type('barbería');
    await enter();
    started(1).answer('Barbería Kings.');

    await wait(TWO_MINUTES - 1000);
    type('pizza');
    await enter();
    expect(runs).toHaveLength(2);
    expect(shown().run?.text).toBe('Pizza Nostra.');

    await wait(2000);
    await enter();
    expect(runs).toHaveLength(3);
    expect(shown().run).toEqual(EMPTY_RUN);
  });

  it('never reuses a run that was aborted halfway', async () => {
    const { type, enter, shown } = renderAssistant();
    type('pizza');
    await enter();
    started(0).emit({ type: 'text', text: 'Pizza Nos' });
    await wait();
    type('barbería');
    await enter();

    type('pizza');
    await enter();

    expect(runs).toHaveLength(3);
    expect(started(2).request.question).toBe('pizza');
    expect(shown().run).toEqual(EMPTY_RUN);
  });
});

describe('useAssistant: a newer question', () => {
  it('aborts the older request, and shows nothing that arrives for it', async () => {
    const { type, enter, shown } = renderAssistant();
    type('pizza');
    await enter();
    expect(started(0).signal.aborted).toBe(false);

    type('barbería');
    expect(started(0).signal.aborted).toBe(false);
    await enter();
    expect(started(0).signal.aborted).toBe(true);

    started(0).emit({ type: 'text', text: 'Pizza Nostra.' });
    await wait();
    expect(shown().run).toEqual(EMPTY_RUN);
    expect(started(1).signal.aborted).toBe(false);
  });
});

describe('useAssistant: no automatic retries', () => {
  it('does not retry a run that fails', async () => {
    const { type, enter, shown } = renderAssistant();
    type('pizza');
    await enter();

    started(0).fail();
    await wait(10_000);

    expect(runs).toHaveLength(1);
    expect(shown().isError).toBe(true);
  });

  it.each([
    ['after an answer', (run: FakeRun) => run.answer('Pizza Nostra.')],
    ['after a failure', (run: FakeRun) => run.fail()],
  ])('starts none on window focus or reconnect %s', async (_case, end) => {
    const { type, enter } = renderAssistant();
    type('pizza');
    await enter();
    end(started(0));
    await wait(TWO_MINUTES + 1000);

    focusManager.setFocused(false);
    focusManager.setFocused(true);
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    await wait(10_000);

    expect(runs).toHaveLength(1);
  });

  it('fails at once with no connection, and does not start by itself when it comes back', async () => {
    onlineManager.setOnline(false);
    const { type, enter, shown } = renderAssistant();
    type('pizza');
    await enter();
    started(0).fail();
    await wait();
    expect(shown().isError).toBe(true);

    onlineManager.setOnline(true);
    await wait(10_000);

    expect(runs).toHaveLength(1);
  });
});
