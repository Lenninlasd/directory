import { afterEach, describe, expect, it } from 'vitest';
import { clockAt, DIRECTORY_TIME_ZONE, dateInTimeZone } from '../../src/domain/timeZone.ts';

// add-store-open-status design D-3 and D-11: the date is read in a given zone, never in the server's own.
describe('dateInTimeZone', () => {
  const originalTimeZone = process.env.TZ;

  afterEach(() => {
    process.env.TZ = originalTimeZone;
  });

  it('gives the date in Colombia, which is still the day before late in the evening (business-editing spec, "Closed today update")', () => {
    expect(dateInTimeZone(new Date('2026-12-07T02:30:00Z'), 'America/Bogota')).toBe('2026-12-06');
  });

  it('gives the new date in Colombia from midnight there', () => {
    expect(dateInTimeZone(new Date('2026-12-07T04:59:59Z'), 'America/Bogota')).toBe('2026-12-06');
    expect(dateInTimeZone(new Date('2026-12-07T05:00:00Z'), 'America/Bogota')).toBe('2026-12-07');
  });

  it('uses the zone it is given', () => {
    expect(dateInTimeZone(new Date('2026-12-07T15:30:00Z'), 'Asia/Tokyo')).toBe('2026-12-08');
    expect(dateInTimeZone(new Date('2026-12-07T15:30:00Z'), 'America/Bogota')).toBe('2026-12-07');
  });

  it('does not depend on the time zone of the server', () => {
    process.env.TZ = 'Asia/Tokyo';

    expect(dateInTimeZone(new Date('2026-12-07T02:30:00Z'), 'America/Bogota')).toBe('2026-12-06');
  });

  it('pads the month and the day to two digits', () => {
    expect(dateInTimeZone(new Date('2027-01-05T12:00:00Z'), 'America/Bogota')).toBe('2027-01-05');
  });
});

// add-directory-assistant design D-18: the same cases as `frontend/test/clock.test.ts`. Instants are given in UTC, so
// the tests pass in any time zone.
describe('clockAt', () => {
  const originalTimeZone = process.env.TZ;

  afterEach(() => {
    process.env.TZ = originalTimeZone;
  });

  it('gives the date, the day of the week, and the minutes in Colombia', () => {
    // Monday 2026-12-07 at 09:00 in Colombia.
    expect(clockAt(new Date('2026-12-07T14:00:00Z'), 'America/Bogota')).toEqual({
      date: '2026-12-07',
      dayOfWeek: 1,
      minutes: 9 * 60,
    });
  });

  it('is still the day before in Colombia after midnight in UTC', () => {
    // Sunday 2026-12-06 at 21:30 in Colombia.
    expect(clockAt(new Date('2026-12-07T02:30:00Z'), 'America/Bogota')).toEqual({
      date: '2026-12-06',
      dayOfWeek: 7,
      minutes: 21 * 60 + 30,
    });
  });

  it('starts the new day at midnight in Colombia, at minute 0', () => {
    expect(clockAt(new Date('2026-12-07T04:59:00Z'), 'America/Bogota')).toEqual({
      date: '2026-12-06',
      dayOfWeek: 7,
      minutes: 23 * 60 + 59,
    });
    expect(clockAt(new Date('2026-12-07T05:00:00Z'), 'America/Bogota')).toEqual({
      date: '2026-12-07',
      dayOfWeek: 1,
      minutes: 0,
    });
  });

  it('numbers the days from Monday 1 to Sunday 7, as the API does', () => {
    const days = [7, 8, 9, 10, 11, 12, 13].map(
      (day) => clockAt(new Date(Date.UTC(2026, 11, day, 17, 0)), 'America/Bogota').dayOfWeek,
    );

    expect(days).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('gives the same values when the server is set to another time zone (directory spec, "Store open status")', () => {
    process.env.TZ = 'Asia/Tokyo';

    expect(clockAt(new Date('2026-12-07T02:30:00Z'), 'America/Bogota')).toEqual({
      date: '2026-12-06',
      dayOfWeek: 7,
      minutes: 21 * 60 + 30,
    });
  });

  it('uses the zone it is given', () => {
    // Tuesday 2026-12-08 at 00:30 in Tokyo, still Monday in Colombia.
    expect(clockAt(new Date('2026-12-07T15:30:00Z'), 'Asia/Tokyo')).toEqual({
      date: '2026-12-08',
      dayOfWeek: 2,
      minutes: 30,
    });
    expect(clockAt(new Date('2026-12-07T15:30:00Z'), 'America/Bogota').date).toBe('2026-12-07');
  });
});

describe('DIRECTORY_TIME_ZONE', () => {
  it('is Colombia (directory spec, "Store open status")', () => {
    expect(DIRECTORY_TIME_ZONE).toBe('America/Bogota');
  });
});
