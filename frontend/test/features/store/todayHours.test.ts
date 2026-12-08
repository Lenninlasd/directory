import { describe, expect, it } from 'vitest';
import type { OpeningHoursRange } from '../../../src/api/businesses.ts';
import type { Clock } from '../../../src/clock.ts';
import { todayHours } from '../../../src/features/store/todayHours.ts';

// Clocks as `clockAt` gives them in Colombia: the day is Colombia's, not the device's (add-store-open-status D-6).
const SATURDAY: Clock = { date: '2026-12-05', dayOfWeek: 6, minutes: 10 * 60 };
const SUNDAY: Clock = { date: '2026-12-06', dayOfWeek: 7, minutes: 10 * 60 };

const week: OpeningHoursRange[] = [
  { dayOfWeek: 1, opens: '07:00', closes: '19:00' },
  { dayOfWeek: 6, opens: '08:00', closes: '14:00' },
];

// directory spec, "Store page business summary", scenarios "Hours of today" and "Closed today".
describe('todayHours', () => {
  it('shows the hours of the current day of the week', () => {
    expect(todayHours(week, null, SATURDAY)).toBe('Hoy · 8:00 a. m. – 2:00 p. m.');
  });

  it('joins two ranges of the day with " y "', () => {
    const split: OpeningHoursRange[] = [
      { dayOfWeek: 6, opens: '08:00', closes: '12:00' },
      { dayOfWeek: 6, opens: '14:00', closes: '24:00' },
    ];

    expect(todayHours(split, null, SATURDAY)).toBe('Hoy · 8:00 a. m. – 12:00 p. m. y 2:00 p. m. – 12:00 a. m.');
  });

  it('says "Cerrado" for a business with hours but none today', () => {
    expect(todayHours([{ dayOfWeek: 1, opens: '07:00', closes: '19:00' }], null, SATURDAY)).toBe('Hoy · Cerrado');
  });

  it('returns null for a business without hours', () => {
    expect(todayHours([], null, SATURDAY)).toBeNull();
  });

  it('reads the ranges of day 7 on a Sunday', () => {
    expect(todayHours([{ dayOfWeek: 7, opens: '09:00', closes: '13:00' }], null, SUNDAY)).toBe(
      'Hoy · 9:00 a. m. – 1:00 p. m.',
    );
  });

  // Scenario "Closed for the day by the admin".
  it('says "Cerrado" when the business is closed today', () => {
    expect(todayHours(week, SATURDAY.date, SATURDAY)).toBe('Hoy · Cerrado');
  });

  // directory spec, "Store open status", scenario "Closed today expires by itself".
  it('shows the usual hours when the business was closed on another day', () => {
    expect(todayHours(week, '2026-12-04', SATURDAY)).toBe('Hoy · 8:00 a. m. – 2:00 p. m.');
  });

  it('leaves out the hours of a business without hours, even when it is closed today', () => {
    expect(todayHours([], SATURDAY.date, SATURDAY)).toBeNull();
  });
});
