/**
 * The time zone where the directory's businesses are: "today" for a closing is read here, whatever the server's
 * own zone (directory spec, "Store open status"; add-store-open-status design D-11). The only place it is written.
 */
export const DIRECTORY_TIME_ZONE = 'America/Bogota';

/**
 * The calendar date of `now` in `timeZone`, as `YYYY-MM-DD` (add-store-open-status design D-3). It asks `Intl`
 * rather than adding an offset, so it holds for zones with daylight saving time too. The parts are put together
 * by hand, so the result does not depend on how a locale orders a date.
 */
export function dateInTimeZone(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(
    now,
  );
  const part = (type: 'year' | 'month' | 'day') => parts.find((candidate) => candidate.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** A moment as read in one time zone (add-directory-assistant design D-18, a copy of `frontend/src/clock.ts`). */
export interface Clock {
  /** `YYYY-MM-DD`, comparable with a business's `closedOn`. */
  date: string;
  /** 1 is Monday, 7 is Sunday, as in the API. */
  dayOfWeek: number;
  /** Minutes since midnight, 0 to 1439. */
  minutes: number;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * The date, day of the week, and minutes of `instant` in `timeZone`. It asks `Intl` for each part, so the result
 * depends neither on the server's zone nor on how a locale orders a date.
 */
export function clockAt(instant: Date, timeZone: string): Clock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((candidate) => candidate.type === type)?.value ?? '';
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    dayOfWeek: WEEKDAYS.indexOf(part('weekday')) + 1,
    minutes: Number(part('hour')) * 60 + Number(part('minute')),
  };
}
