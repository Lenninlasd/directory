import { useId, useState } from 'react';
import type { Business } from '../../api/businesses.ts';
import { UnauthorizedError } from '../../api/openingHours.ts';
import { strings } from '../../strings.ts';
import { AdminKeyDialog } from './AdminKeyDialog.tsx';
import { clearAdminKey, getAdminKey, setAdminKey } from './adminKey.ts';
import { useSaveClosedToday } from './useClosedTodayMutation.ts';

interface ClosedTodaySwitchProps {
  /** The business as stored in the list; `closedOn` gives the stored position. */
  business: Pick<Business, 'id' | 'closedOn'>;
  /** Today's date (`YYYY-MM-DD`) in the directory's time zone, from the clock of the page that shows it. */
  today: string;
}

/**
 * "Recibir pedidos hoy" (business-editing spec, "Closed today control"; add-store-open-status design D-9). It holds
 * only UI state: the change waiting for a key. The position comes from the list, or from the mutation's variables
 * while saving, so an error falls back to the stored position with no copy of it in state (AGENTS.md).
 */
export function ClosedTodaySwitch({ business, today }: ClosedTodaySwitchProps) {
  const labelId = useId();
  const hintId = useId();
  // Opens the key dialog when not null: the `closedToday` to send once a key is entered (the key flow of
  // OpeningHoursEditor, business-editing design D-19).
  const [closedTodayAwaitingKey, setClosedTodayAwaitingKey] = useState<boolean | null>(null);
  const [keyRejected, setKeyRejected] = useState(false);
  const saving = useSaveClosedToday();

  // An earlier date is an expired mark, so only today's date turns the switch off (scenario "An expired mark").
  const isStoredOn = business.closedOn !== today;
  const isOn = saving.isPending ? !saving.variables.closedToday : isStoredOn;

  const run = (closedToday: boolean, adminKey: string) => {
    saving.mutate(
      { businessId: business.id, closedToday, adminKey },
      {
        // A `401` forgets the kept key and asks for a new one, then sends the same change (scenario "Wrong key").
        onError: (error) => {
          if (error instanceof UnauthorizedError) {
            clearAdminKey();
            setKeyRejected(true);
            setClosedTodayAwaitingKey(closedToday);
          }
        },
      },
    );
  };

  // aria-disabled rather than disabled, so the switch keeps the focus while saving (design D-9).
  const turn = () => {
    if (saving.isPending) {
      return;
    }
    // Turning off a switch that is on closes the business for today.
    const closedToday = isStoredOn;
    const adminKey = getAdminKey();
    if (adminKey === null) {
      setKeyRejected(false);
      setClosedTodayAwaitingKey(closedToday);
      return;
    }
    run(closedToday, adminKey);
  };

  const submitKey = (adminKey: string) => {
    // Kept for the tab. If the storage is blocked, the key is still used for this request.
    setAdminKey(adminKey);
    const closedToday = closedTodayAwaitingKey;
    setClosedTodayAwaitingKey(null);
    if (closedToday !== null) {
      run(closedToday, adminKey);
    }
  };

  const statusText = (): string => {
    if (saving.isPending) {
      return strings.saving;
    }
    if (saving.isSuccess) {
      return strings.closedTodaySaved;
    }
    if (saving.isError && !(saving.error instanceof UnauthorizedError)) {
      return strings.closedTodayError;
    }
    return '';
  };

  return (
    <div className="flex flex-col gap-1">
      {/* A native button, so Space and Enter turn it with no key handling of ours. The whole row is the target. */}
      <button
        type="button"
        role="switch"
        aria-checked={isOn}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        aria-disabled={saving.isPending || undefined}
        onClick={turn}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-disabled:cursor-progress"
      >
        <span className="flex flex-col">
          <span id={labelId} className="font-medium text-ink">
            {strings.receiveOrdersToday}
          </span>
          <span id={hintId} className="text-ink-muted">
            {isOn ? strings.receiveOrdersByHours : strings.closedForTheDay}
          </span>
        </span>
        {/* On: a filled track with the thumb at the end. Off: an outlined track with the thumb at the start. The
            place and the fill differ, not only the color (scenario "Look"). */}
        <span
          aria-hidden="true"
          className={`inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 ${isOn ? 'border-brand bg-brand' : 'border-ink-muted bg-surface'}`}
        >
          <span
            className={`size-5 rounded-full motion-safe:transition-transform ${isOn ? 'translate-x-5.5 bg-surface' : 'translate-x-0.5 bg-ink-muted'}`}
          />
        </span>
      </button>
      {/* Always rendered, so screen readers announce each new text. */}
      <p role="status" className="text-ink empty:hidden">
        {statusText()}
      </p>
      <AdminKeyDialog
        open={closedTodayAwaitingKey !== null}
        rejected={keyRejected}
        onSubmit={submitKey}
        onClose={() => setClosedTodayAwaitingKey(null)}
      />
    </div>
  );
}
