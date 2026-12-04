import { describe, expect, it } from 'vitest';
import type { OpeningHoursRange } from '../../../src/api/businesses.ts';
import { todayHours } from '../../../src/features/store/todayHours.ts';

// Local dates, since the day is the device's day (add-store-page design D-16).
const SATURDAY = new Date(2026, 11, 5, 10, 0);
const SUNDAY = new Date(2026, 11, 6, 10, 0);

const week: OpeningHoursRange[] = [
  { dayOfWeek: 1, opens: '07:00', closes: '19:00' },
  { dayOfWeek: 6, opens: '08:00', closes: '14:00' },
];

// directory spec, "Store page business summary", scenarios "Hours of today" and "Closed today".
describe('todayHours', () => {
  it('shows the hours of the current day of the week', () => {
    expect(todayHours(week, SATURDAY)).toBe('Hoy · 8:00 a. m. – 2:00 p. m.');
  });

  it('joins two ranges of the day with " y "', () => {
    const split: OpeningHoursRange[] = [
      { dayOfWeek: 6, opens: '08:00', closes: '12:00' },
      { dayOfWeek: 6, opens: '14:00', closes: '24:00' },
    ];

    expect(todayHours(split, SATURDAY)).toBe('Hoy · 8:00 a. m. – 12:00 p. m. y 2:00 p. m. – 12:00 a. m.');
  });

  it('says "Cerrado" for a business with hours but none today', () => {
    expect(todayHours([{ dayOfWeek: 1, opens: '07:00', closes: '19:00' }], SATURDAY)).toBe('Hoy · Cerrado');
  });

  it('returns null for a business without hours', () => {
    expect(todayHours([], SATURDAY)).toBeNull();
  });

  it('reads the ranges of day 7 on a Sunday, whose getDay() is 0', () => {
    expect(SUNDAY.getDay()).toBe(0);

    expect(todayHours([{ dayOfWeek: 7, opens: '09:00', closes: '13:00' }], SUNDAY)).toBe(
      'Hoy · 9:00 a. m. – 1:00 p. m.',
    );
  });
});
