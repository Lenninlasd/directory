import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { clockAt, type Clock } from './clock.ts';

const TICK_MS = 60_000;

/** Calls `onTick` every minute, so a status follows the time within one minute ("Store open status"). */
function subscribe(onTick: () => void): () => void {
  const interval = setInterval(onTick, TICK_MS);
  return () => clearInterval(interval);
}

/**
 * The clock in `timeZone`, kept current (add-store-open-status design D-7). The snapshot is a text of the date,
 * day, and minute, so React re-renders only when the minute changes, not on every tick.
 */
export function useClock(timeZone: string): Clock {
  const getSnapshot = useCallback(() => {
    const { date, dayOfWeek, minutes } = clockAt(new Date(), timeZone);
    return `${date} ${dayOfWeek} ${minutes}`;
  }, [timeZone]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);
  return useMemo(() => {
    const [date = '', dayOfWeek = '0', minutes = '0'] = snapshot.split(' ');
    return { date, dayOfWeek: Number(dayOfWeek), minutes: Number(minutes) };
  }, [snapshot]);
}
