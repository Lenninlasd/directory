import { describe, expect, it } from 'vitest';
import type { OpeningHoursRange } from '../../../src/api/businesses.ts';
import type { Clock } from '../../../src/clock.ts';
import { openStatus, openStatusText } from '../../../src/features/store/openStatus.ts';

// The week of the scenario "Status text": Monday to Friday 08:00–12:00 and 14:00–18:00, Saturday 07:00–13:00,
// closed on Sunday.
const week: OpeningHoursRange[] = [1, 2, 3, 4, 5].flatMap((dayOfWeek) => [
  { dayOfWeek, opens: '08:00', closes: '12:00' },
  { dayOfWeek, opens: '14:00', closes: '18:00' },
]);
week.push({ dayOfWeek: 6, opens: '07:00', closes: '13:00' });

const MONDAY = { date: '2026-12-07', dayOfWeek: 1 };
const FRIDAY_BEFORE = '2026-12-04';
const SATURDAY = { date: '2026-12-12', dayOfWeek: 6 };
const SUNDAY = { date: '2026-12-13', dayOfWeek: 7 };

/** A clock on `day` at `HH:MM`, as `clockAt` gives it in Colombia. */
function at(day: { date: string; dayOfWeek: number }, time: string): Clock {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return { ...day, minutes: hours * 60 + minutes };
}

// directory spec, "Store open status", scenario "Status text".
describe('the table of "Status text"', () => {
  it.each<[string, Clock, string | null, string, string]>([
    ['Monday 09:00', at(MONDAY, '09:00'), null, 'Abierto · cierra a las 12:00 p. m.', 'Abierto'],
    ['Saturday 08:00', at(SATURDAY, '08:00'), null, 'Abierto · cierra a la 1:00 p. m.', 'Abierto'],
    ['Monday 12:00', at(MONDAY, '12:00'), null, 'Cerrado · abre hoy a las 2:00 p. m.', 'Cerrado'],
    ['Monday 19:00', at(MONDAY, '19:00'), null, 'Cerrado · abre mañana a las 8:00 a. m.', 'Cerrado'],
    ['Saturday 14:00', at(SATURDAY, '14:00'), null, 'Cerrado · abre el lunes a las 8:00 a. m.', 'Cerrado'],
    ['Sunday 10:00', at(SUNDAY, '10:00'), null, 'Cerrado · abre mañana a las 8:00 a. m.', 'Cerrado'],
    ['Monday 09:00, closed that Monday', at(MONDAY, '09:00'), MONDAY.date, 'Cerrado hoy · abre mañana a las 8:00 a. m.', 'Cerrado'],
    ['Monday 19:00, closed that Monday', at(MONDAY, '19:00'), MONDAY.date, 'Cerrado hoy · abre mañana a las 8:00 a. m.', 'Cerrado'],
    ['Monday 09:00, closed the Friday before', at(MONDAY, '09:00'), FRIDAY_BEFORE, 'Abierto · cierra a las 12:00 p. m.', 'Abierto'],
  ])('%s', (_case, clock, closedOn, storePage, tile) => {
    expect(openStatusText(openStatus(week, closedOn, clock))).toEqual({ full: storePage, short: tile });
  });
});

describe('openStatus', () => {
  it('includes the opening minute of a range and excludes its closing minute', () => {
    expect(openStatus(week, null, at(MONDAY, '08:00'))).toEqual({ kind: 'open', closesAt: '12:00' });
    expect(openStatus(week, null, at(MONDAY, '11:59'))).toEqual({ kind: 'open', closesAt: '12:00' });
    expect(openStatus(week, null, at(MONDAY, '07:59'))).toEqual({
      kind: 'closed',
      nextOpening: { day: 'today', time: '08:00' },
    });
    expect(openStatus(week, null, at(MONDAY, '18:00'))).toEqual({
      kind: 'closed',
      nextOpening: { day: 'tomorrow', time: '08:00' },
    });
  });

  // Scenario "Closed today expires by itself".
  it('ignores a closing of another date', () => {
    expect(openStatus(week, FRIDAY_BEFORE, at(MONDAY, '15:00'))).toEqual({ kind: 'open', closesAt: '18:00' });
    expect(openStatus(week, '2026-12-08', at(MONDAY, '15:00'))).toEqual({ kind: 'open', closesAt: '18:00' });
  });

  // Scenario "Only closing": no mark opens a store outside its hours.
  it('keeps a store outside its hours closed whatever closedOn says', () => {
    expect(openStatus(week, null, at(SUNDAY, '10:00')).kind).toBe('closed');
    expect(openStatus(week, FRIDAY_BEFORE, at(SUNDAY, '10:00')).kind).toBe('closed');
    expect(openStatus(week, SUNDAY.date, at(SUNDAY, '10:00')).kind).toBe('closedToday');
  });

  it('searches the next opening of a store closed today from tomorrow', () => {
    expect(openStatus(week, MONDAY.date, at(MONDAY, '07:00'))).toEqual({
      kind: 'closedToday',
      nextOpening: { day: 'tomorrow', time: '08:00' },
    });
    expect(openStatus(week, SATURDAY.date, at(SATURDAY, '08:00'))).toEqual({
      kind: 'closedToday',
      nextOpening: { day: 1, time: '08:00' },
    });
  });

  // Scenario "No hours".
  it('gives no status to a business without hours that is not closed today', () => {
    expect(openStatus([], null, at(MONDAY, '09:00'))).toEqual({ kind: 'none' });
    expect(openStatus([], FRIDAY_BEFORE, at(MONDAY, '09:00'))).toEqual({ kind: 'none' });
  });

  // Scenario "No hours and closed today".
  it('closes a business without hours that is closed today, with no next opening', () => {
    expect(openStatus([], MONDAY.date, at(MONDAY, '09:00'))).toEqual({ kind: 'closedToday', nextOpening: null });
  });

  it('searches the next opening over the next seven days, the same day of next week included', () => {
    const mondaysOnly: OpeningHoursRange[] = [{ dayOfWeek: 1, opens: '08:00', closes: '12:00' }];
    const wednesdaysOnly: OpeningHoursRange[] = [{ dayOfWeek: 3, opens: '10:00', closes: '12:00' }];

    expect(openStatus(mondaysOnly, null, at(MONDAY, '13:00'))).toEqual({
      kind: 'closed',
      nextOpening: { day: 1, time: '08:00' },
    });
    expect(openStatus(wednesdaysOnly, null, at(MONDAY, '13:00'))).toEqual({
      kind: 'closed',
      nextOpening: { day: 3, time: '10:00' },
    });
  });

  // "Opening hours validity" accepts ranges that only touch: the store closes at the end of the last one.
  it('closes at the end of ranges of the same day that touch', () => {
    const touching: OpeningHoursRange[] = [
      { dayOfWeek: 1, opens: '08:00', closes: '12:00' },
      { dayOfWeek: 1, opens: '12:00', closes: '18:00' },
    ];

    expect(openStatus(touching, null, at(MONDAY, '09:00'))).toEqual({ kind: 'open', closesAt: '18:00' });
  });

  it('reads a closing at 24:00 as the end of the day', () => {
    const lateDay: OpeningHoursRange[] = [{ dayOfWeek: 1, opens: '14:00', closes: '24:00' }];

    expect(openStatus(lateDay, null, at(MONDAY, '23:59'))).toEqual({ kind: 'open', closesAt: '24:00' });
  });
});

describe('openStatusText', () => {
  it('gives no text for no status', () => {
    expect(openStatusText({ kind: 'none' })).toBeNull();
  });

  it('says "Cerrado hoy" with no next opening for a business without hours closed today', () => {
    expect(openStatusText({ kind: 'closedToday', nextOpening: null })).toEqual({ full: 'Cerrado hoy', short: 'Cerrado' });
  });

  it('uses "a la" for 1 o\'clock and "a las" for every other hour', () => {
    expect(openStatusText({ kind: 'open', closesAt: '13:00' })?.full).toBe('Abierto · cierra a la 1:00 p. m.');
    expect(openStatusText({ kind: 'open', closesAt: '01:30' })?.full).toBe('Abierto · cierra a la 1:30 a. m.');
    expect(openStatusText({ kind: 'open', closesAt: '10:00' })?.full).toBe('Abierto · cierra a las 10:00 a. m.');
    expect(openStatusText({ kind: 'open', closesAt: '11:00' })?.full).toBe('Abierto · cierra a las 11:00 a. m.');
    expect(openStatusText({ kind: 'open', closesAt: '24:00' })?.full).toBe('Abierto · cierra a las 12:00 a. m.');
  });

  it('names the day of a later opening in lowercase', () => {
    expect(openStatusText({ kind: 'closed', nextOpening: { day: 3, time: '10:00' } })?.full).toBe(
      'Cerrado · abre el miércoles a las 10:00 a. m.',
    );
    expect(openStatusText({ kind: 'closedToday', nextOpening: { day: 7, time: '09:00' } })?.full).toBe(
      'Cerrado hoy · abre el domingo a las 9:00 a. m.',
    );
  });
});
