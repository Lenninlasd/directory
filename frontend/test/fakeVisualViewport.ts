import { act } from '@testing-library/react';
import { vi } from 'vitest';

interface VisualViewportValues {
  height: number;
  offsetTop: number;
  scale: number;
}

/**
 * jsdom has no `window.visualViewport`, so this stands in for it, at the size of jsdom's window (768 px tall).
 * `change` sets new values and fires the event a browser would. Undo it with `vi.unstubAllGlobals()`.
 */
export function stubVisualViewport() {
  const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
  vi.stubGlobal('visualViewport', viewport);

  const change = (values: Partial<VisualViewportValues>, eventName: 'resize' | 'scroll' = 'resize') =>
    act(() => {
      Object.assign(viewport, values);
      viewport.dispatchEvent(new Event(eventName));
    });

  return {
    viewport,
    change,
    openKeyboard: () => change({ height: window.innerHeight - 300 }),
    closeKeyboard: () => change({ height: window.innerHeight, offsetTop: 0 }),
  };
}
