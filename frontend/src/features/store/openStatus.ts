import type { OpeningHoursRange } from '../../api/businesses.ts';
import type { Clock } from '../../clock.ts';
import { strings } from '../../strings.ts';
import { formatTime } from '../businesses/openingHours.ts';

/** When a closed store opens again: later today, tomorrow, or on a day of the week (1 is Monday, 7 is Sunday). */
export interface NextOpening {
  day: 'today' | 'tomorrow' | number;
  /** `HH:MM`, 24-hour. */
  time: string;
}

/** The status of a store now (directory spec, "Store open status"; add-store-open-status design D-5). */
export type OpenStatus =
  | { kind: 'none' }
  | { kind: 'open'; closesAt: string }
  | { kind: 'closed'; nextOpening: NextOpening | null }
  | { kind: 'closedToday'; nextOpening: NextOpening | null };

/** The status line of the store page and the word of the tile. */
export interface OpenStatusText {
  full: string;
  short: string;
}

function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** The ranges of one day, by opening time. */
function rangesOn(openingHours: OpeningHoursRange[], dayOfWeek: number): OpeningHoursRange[] {
  return openingHours
    .filter((range) => range.dayOfWeek === dayOfWeek)
    .sort((left, right) => toMinutes(left.opens) - toMinutes(right.opens));
}

/** The end of `current`, or of the last range of the day that follows it with no gap ("Opening hours validity"). */
function closingTime(rangesOfDay: OpeningHoursRange[], current: OpeningHoursRange): string {
  let closes = current.closes;
  for (const range of rangesOfDay) {
    if (range.opens === closes) {
      closes = range.closes;
    }
  }
  return closes;
}

/**
 * The first opening after now, searched over the rest of today, unless the store is closed for the day, and the
 * next seven days, so a store open one day a week finds the same day of next week.
 */
function nextOpening(openingHours: OpeningHoursRange[], clock: Clock, fromTomorrow: boolean): NextOpening | null {
  if (!fromTomorrow) {
    const later = rangesOn(openingHours, clock.dayOfWeek).find((range) => toMinutes(range.opens) > clock.minutes);
    if (later !== undefined) {
      return { day: 'today', time: later.opens };
    }
  }
  for (let offset = 1; offset <= 7; offset += 1) {
    const dayOfWeek = ((clock.dayOfWeek - 1 + offset) % 7) + 1;
    const [first] = rangesOn(openingHours, dayOfWeek);
    if (first !== undefined) {
      return { day: offset === 1 ? 'tomorrow' : dayOfWeek, time: first.opens };
    }
  }
  return null;
}

/**
 * Whether a store is open now. Open inside a range of its hours, which includes its opening minute and excludes its
 * closing minute, unless `closedOn` is the clock's date. A `closedOn` of any other date is ignored, so a closing
 * expires by itself, and nothing opens a store outside its hours.
 */
export function openStatus(openingHours: OpeningHoursRange[], closedOn: string | null, clock: Clock): OpenStatus {
  const closedToday = closedOn === clock.date;
  if (openingHours.length === 0) {
    return closedToday ? { kind: 'closedToday', nextOpening: null } : { kind: 'none' };
  }
  if (closedToday) {
    return { kind: 'closedToday', nextOpening: nextOpening(openingHours, clock, true) };
  }

  const today = rangesOn(openingHours, clock.dayOfWeek);
  const current = today.find(
    (range) => toMinutes(range.opens) <= clock.minutes && clock.minutes < toMinutes(range.closes),
  );
  if (current !== undefined) {
    return { kind: 'open', closesAt: closingTime(today, current) };
  }
  return { kind: 'closed', nextOpening: nextOpening(openingHours, clock, false) };
}

function opensText({ day, time }: NextOpening): string {
  const dayText =
    day === 'today'
      ? strings.opensToday
      : day === 'tomorrow'
        ? strings.opensTomorrow
        : strings.opensOnDay((strings.dayNames[day - 1] ?? '').toLowerCase());
  return strings.opensAt(dayText, formatTime(time));
}

/** The texts of a status (directory spec, "Store open status", scenario "Status text"), or `null` for no status. */
export function openStatusText(status: OpenStatus): OpenStatusText | null {
  switch (status.kind) {
    case 'none':
      return null;
    case 'open':
      return {
        full: strings.openStatusLine(strings.openNow, strings.closesAt(formatTime(status.closesAt))),
        short: strings.openNow,
      };
    case 'closed':
    case 'closedToday': {
      const word = status.kind === 'closed' ? strings.closedNow : strings.closedForToday;
      return {
        full: status.nextOpening === null ? word : strings.openStatusLine(word, opensText(status.nextOpening)),
        short: strings.closedNow,
      };
    }
  }
}
