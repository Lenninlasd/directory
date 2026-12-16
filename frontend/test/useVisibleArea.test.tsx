import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useVisibleArea } from '../src/useVisibleArea.ts';
import { stubVisualViewport } from './fakeVisualViewport.ts';

// business-editing spec, "Hours editor and the on-screen keyboard"; fix-hours-editor-keyboard design D-1.
// jsdom's window is 768 px tall.
describe('useVisibleArea', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives no style in a browser without visualViewport', () => {
    const { result } = renderHook(() => useVisibleArea());

    expect(result.current).toBeUndefined();
  });

  it('gives no style while the keyboard is closed', () => {
    stubVisualViewport();
    const { result } = renderHook(() => useVisibleArea());

    expect(result.current).toBeUndefined();
  });

  it('gives the covered space and the visible height while the keyboard is open', () => {
    const { openKeyboard, closeKeyboard } = stubVisualViewport();
    const { result } = renderHook(() => useVisibleArea());

    openKeyboard();
    expect(result.current).toEqual({ '--visible-bottom': '300px', '--visible-height': '468px' });

    closeKeyboard();
    expect(result.current).toBeUndefined();
  });

  it('follows the visible area when the browser moves it', () => {
    const { openKeyboard, change } = stubVisualViewport();
    const { result } = renderHook(() => useVisibleArea());
    openKeyboard();

    change({ offsetTop: 100 }, 'scroll');
    expect(result.current).toEqual({ '--visible-bottom': '200px', '--visible-height': '468px' });

    // Moved all the way down: nothing is covered below, but the height is still limited.
    change({ offsetTop: 300 }, 'scroll');
    expect(result.current).toEqual({ '--visible-bottom': '0px', '--visible-height': '468px' });
  });

  it('gives whole pixels', () => {
    const { change } = stubVisualViewport();
    const { result } = renderHook(() => useVisibleArea());

    change({ height: 467.6 });

    expect(result.current).toEqual({ '--visible-bottom': '300px', '--visible-height': '468px' });
  });

  it('ignores a small difference, such as a browser bar, which is not a keyboard', () => {
    const { change } = stubVisualViewport();
    const { result } = renderHook(() => useVisibleArea());

    change({ height: 768 - 60 });

    expect(result.current).toBeUndefined();
  });

  it('gives no style while the page is zoomed', () => {
    const { change } = stubVisualViewport();
    const { result } = renderHook(() => useVisibleArea());

    change({ height: 384, scale: 2 });

    expect(result.current).toBeUndefined();
  });

  it('keeps the same style object when an event changes nothing', () => {
    const { openKeyboard, change } = stubVisualViewport();
    const { result } = renderHook(() => useVisibleArea());
    openKeyboard();
    const style = result.current;

    change({});

    expect(style).toBeDefined();
    expect(result.current).toBe(style);
  });

  it('stops listening on unmount', () => {
    const { viewport } = stubVisualViewport();
    const added = vi.spyOn(viewport, 'addEventListener');
    const removed = vi.spyOn(viewport, 'removeEventListener');
    const { unmount } = renderHook(() => useVisibleArea());
    expect(added.mock.calls.map(([name]) => name)).toEqual(['resize', 'scroll']);

    unmount();

    expect(removed.mock.calls).toEqual(added.mock.calls);
  });
});
