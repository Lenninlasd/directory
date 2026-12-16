import { DIRECTORY_TIME_ZONE, dateInTimeZone } from '../domain/timeZone.ts';

/**
 * Stores the closing date of one active business, or clears it with `null`. Returns what was stored, or `null`
 * when no active business has that id, so nothing was written.
 */
export type UpdateClosedOn = (id: string, closedOn: string | null) => Promise<{ closedOn: string | null } | null>;

export interface SaveBusinessClosedTodayDependencies {
  updateClosedOn: UpdateClosedOn;
  /** The current instant. Injected, so tests fix the clock (add-store-open-status design D-3). */
  now: () => Date;
}

export type SaveBusinessClosedTodayOutcome =
  | { status: 'not_found' }
  | { status: 'invalid_closed_today' }
  | { status: 'saved'; closedOn: string | null };

// The canonical form only, as the other editing services: a malformed id answers `404` before the `uuid` cast.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The value of `closedToday`, or `null` unless the body has exactly that key with a boolean value (design D-4). */
function readClosedToday(body: Record<string, unknown> | undefined): boolean | null {
  if (body === undefined) {
    return null;
  }
  const keys = Object.keys(body);
  const closedToday = body.closedToday;
  return keys.length === 1 && keys[0] === 'closedToday' && typeof closedToday === 'boolean' ? closedToday : null;
}

/**
 * Closes one business for the rest of today, or clears the mark (business-editing spec, "Closed today update").
 * The server decides the date, in the directory's time zone, so a device with a wrong clock cannot close a store
 * on another day (design D-3). It never calls the model. A database failure is thrown to the caller.
 */
export async function saveBusinessClosedToday(
  input: { id: string; body: Record<string, unknown> | undefined },
  { updateClosedOn, now }: SaveBusinessClosedTodayDependencies,
): Promise<SaveBusinessClosedTodayOutcome> {
  if (!UUID.test(input.id)) {
    return { status: 'not_found' };
  }

  const closedToday = readClosedToday(input.body);
  if (closedToday === null) {
    return { status: 'invalid_closed_today' };
  }

  const closedOn = closedToday ? dateInTimeZone(now(), DIRECTORY_TIME_ZONE) : null;
  const stored = await updateClosedOn(input.id, closedOn);
  return stored === null ? { status: 'not_found' } : { status: 'saved', closedOn: stored.closedOn };
}
