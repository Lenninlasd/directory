import type { OpeningHoursRange } from '../../api/businesses.ts';
import { formatDay } from '../businesses/openingHours.ts';
import { strings } from '../../strings.ts';

/**
 * "Hoy · 8:00 a. m. – 2:00 p. m.", "Hoy · Cerrado", or `null` for a business without hours (directory spec,
 * "Store page business summary"). The day is the device's local day, with Monday as 1, as in the API
 * (add-store-page design D-16).
 */
export function todayHours(openingHours: OpeningHoursRange[], date: Date): string | null {
  if (openingHours.length === 0) {
    return null;
  }
  const dayOfWeek = ((date.getDay() + 6) % 7) + 1;
  return strings.todayHours(formatDay(openingHours.filter((range) => range.dayOfWeek === dayOfWeek)));
}
