import type { OpeningHoursRange } from '../../api/businesses.ts';
import type { Clock } from '../../clock.ts';
import { formatDay } from '../businesses/openingHours.ts';
import { strings } from '../../strings.ts';

/**
 * "Hoy · 8:00 a. m. – 2:00 p. m.", "Hoy · Cerrado", or `null` for a business without hours (directory spec,
 * "Store page business summary"). The day is the clock's, read in the directory's time zone, so it always agrees
 * with the open status; a business closed today reads "Cerrado" (add-store-open-status design D-6).
 */
export function todayHours(openingHours: OpeningHoursRange[], closedOn: string | null, clock: Clock): string | null {
  if (openingHours.length === 0) {
    return null;
  }
  const rangesOfToday =
    closedOn === clock.date ? [] : openingHours.filter((range) => range.dayOfWeek === clock.dayOfWeek);
  return strings.todayHours(formatDay(rangesOfToday));
}
