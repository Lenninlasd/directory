import { openStatusText, type OpenStatus } from './openStatus.ts';

interface OpenStatusBadgeProps {
  status: OpenStatus;
  /**
   * `storePage` shows the whole line with a roast dot when closed; `tile` shows the word with an ink-muted dot; `dialog`
   * shows the whole line with the ink-muted dot of the directory (add-store-open-status design D-10).
   */
  variant: 'storePage' | 'tile' | 'dialog';
}

const closedDotClassName = { storePage: 'bg-roast', tile: 'bg-ink-muted', dialog: 'bg-ink-muted' } as const;

/**
 * The dot and the text of a store's status, or nothing for no status (directory spec, "Store open status", scenario
 * "Look"; add-store-open-status design D-10). The dot is hidden from assistive technology: the text alone says it.
 */
export function OpenStatusBadge({ status, variant }: OpenStatusBadgeProps) {
  const text = openStatusText(status);
  if (text === null) {
    return null;
  }
  const dotClassName = status.kind === 'open' ? 'bg-open' : closedDotClassName[variant];
  return (
    <>
      <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${dotClassName}`} />
      <span>{variant === 'tile' ? text.short : text.full}</span>
    </>
  );
}
