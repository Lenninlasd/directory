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
