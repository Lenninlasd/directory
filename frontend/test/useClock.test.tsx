import { act, render as renderElement, screen } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useClock } from '../src/useClock.ts';

let renders = 0;

/** Shows the clock. */
function ClockProbe({ timeZone }: { timeZone: string }) {
  const clock = useClock(timeZone);
  return <p>{`${clock.date} ${clock.dayOfWeek} ${clock.minutes}`}</p>;
}

/** Renders `element` and counts its commits in `renders`. */
function render(element: React.ReactElement) {
  return renderElement(
    <Profiler id="clock" onRender={() => (renders += 1)}>
      {element}
    </Profiler>,
  );
}

// add-store-open-status design D-7. Instants are given in UTC, so the tests pass in any time zone.
describe('useClock', () => {
  beforeEach(() => {
    renders = 0;
    vi.useFakeTimers();
    // Monday 2026-12-07 at 09:00 in Colombia.
    vi.setSystemTime(new Date('2026-12-07T14:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the clock in the zone it is given', () => {
    render(<ClockProbe timeZone="America/Bogota" />);

    expect(screen.getByText('2026-12-07 1 540')).toBeInTheDocument();
  });

  it('reads another zone when given one', () => {
    render(<ClockProbe timeZone="Asia/Tokyo" />);

    // Monday 23:00 in Tokyo.
    expect(screen.getByText('2026-12-07 1 1380')).toBeInTheDocument();
  });

  // directory spec, "Store open status", scenario "Time passes": within one minute.
  it('re-renders once the minute has changed, within one minute', () => {
    render(<ClockProbe timeZone="America/Bogota" />);

    act(() => {
      vi.advanceTimersByTime(59_999);
    });
    expect(renders).toBe(1);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText('2026-12-07 1 541')).toBeInTheDocument();
    expect(renders).toBe(2);
  });

  it('follows the date into the next day', () => {
    // Monday 23:59:30 in Colombia.
    vi.setSystemTime(new Date('2026-12-08T04:59:30Z'));
    render(<ClockProbe timeZone="America/Bogota" />);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(screen.getByText('2026-12-08 2 0')).toBeInTheDocument();
  });

  it('does not re-render when the interval fires within the same minute', () => {
    render(<ClockProbe timeZone="America/Bogota" />);
    // The device's clock is set back a minute, so the next tick lands on 09:00 again.
    vi.setSystemTime(new Date('2026-12-07T13:59:00Z'));

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    // The tick fired at 09:00 and found the same minute.
    expect(new Date().toISOString()).toBe('2026-12-07T14:00:00.000Z');
    expect(screen.getByText('2026-12-07 1 540')).toBeInTheDocument();
    expect(renders).toBe(1);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText('2026-12-07 1 541')).toBeInTheDocument();
    expect(renders).toBe(2);
  });

  it('clears its interval on unmount', () => {
    const { unmount } = render(<ClockProbe timeZone="America/Bogota" />);
    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
