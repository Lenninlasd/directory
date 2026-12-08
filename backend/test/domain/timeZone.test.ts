import { afterEach, describe, expect, it } from 'vitest';
import { DIRECTORY_TIME_ZONE, dateInTimeZone } from '../../src/domain/timeZone.ts';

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

describe('DIRECTORY_TIME_ZONE', () => {
  it('is Colombia (directory spec, "Store open status")', () => {
    expect(DIRECTORY_TIME_ZONE).toBe('America/Bogota');
  });
});
