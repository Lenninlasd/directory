import type { OpeningHoursRange } from './types.ts';

// Copied from frontend/src/features/businesses/openingHours.ts (directory spec, "Opening hours display"),
// with the texts inline, plus the hours of today. Copies drift (playground/README.md).

const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** `HH:MM` (24-hour) to "7:00 a. m."; `00:00` and `24:00` are both "12:00 a. m.". */
function formatTime(time: string): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  const hourOfDay = hours % 24;
  const hour12 = hourOfDay % 12 === 0 ? 12 : hourOfDay % 12;
  return `${hour12}:${String(minutes).padStart(2, '0')} ${hourOfDay < 12 ? 'a. m.' : 'p. m.'}`;
}

/** The hours of one day (1 is Monday): its ranges joined by " y ", or "Cerrado". */
export function formatDay(ranges: OpeningHoursRange[], dayOfWeek: number): string {
  const today = ranges.filter((range) => range.dayOfWeek === dayOfWeek);
  if (today.length === 0) return 'Cerrado';
  return today.map((range) => `${formatTime(range.opens)} – ${formatTime(range.closes)}`).join(' y ');
}

function formatDayGroup(first: number, last: number): string {
  const firstName = DAY_NAMES[first] ?? '';
  if (first === last) return firstName;
  return `${firstName} ${last === first + 1 ? 'y' : 'a'} ${(DAY_NAMES[last] ?? '').toLowerCase()}`;
}

/** Monday to Sunday, one line per run of days with the same hours: "Lunes a viernes · 7:00 a. m. – 7:00 p. m.". */
export function formatOpeningHours(ranges: OpeningHoursRange[]): string[] {
  if (ranges.length === 0) return [];
  const days = DAY_NAMES.map((_name, index) => formatDay(ranges, index + 1));
  const lines: string[] = [];
  let groupStart = 0;
  days.forEach((hours, index) => {
    if (days[index + 1] !== hours) {
      lines.push(`${formatDayGroup(groupStart, index)} · ${hours}`);
      groupStart = index + 1;
    }
  });
  return lines;
}

/** 1 is Monday, 7 is Sunday, as in the API. `Date.getDay()` starts on Sunday. */
export const dayOfWeek = (date: Date): number => ((date.getDay() + 6) % 7) + 1;
