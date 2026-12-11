import type { AssistantCardData } from '../../api/assistant.ts';
import type { Clock } from '../../clock.ts';
import { strings } from '../../strings.ts';
import { appearanceFor } from '../businesses/categoryAppearance.ts';
import { normalizeForMatching } from '../businesses/directory.ts';
import { OpenBusinessControl } from '../businesses/OpenBusinessControl.tsx';
import { WhatsAppIconLink } from '../businesses/WhatsAppButton.tsx';
import { OpenStatusBadge } from '../store/OpenStatusBadge.tsx';
import { openStatus } from '../store/openStatus.ts';
import { productTitle } from '../store/order.ts';
import { priceText } from '../store/price.ts';

interface AssistantCardProps {
  card: AssistantCardData;
  /** In admin mode every card opens the detail dialog, as the tiles do. */
  adminMode: boolean;
  /** The directory's one clock, for the open status. */
  clock: Clock;
  /** Called with the control that was activated, as on the tiles. */
  onOpen: (trigger: HTMLElement) => void;
}

/** A business the assistant cites (directory-assistant spec, "Assistant cards"; add-directory-assistant design D-30). */
export function AssistantCard({ card, adminMode, clock, onOpen }: AssistantCardProps) {
  const { icon: Icon, coverClass } = appearanceFor(normalizeForMatching(card.category));
  const status = openStatus(card.openingHours, card.closedOn, clock);

  return (
    <article className="relative flex items-center gap-3 rounded-xl border border-border bg-surface p-3">
      <OpenBusinessControl business={card} adminMode={adminMode} onOpen={onOpen} />
      <div className={`grid size-12 shrink-0 place-items-center rounded-lg bg-linear-to-br ${coverClass}`}>
        <Icon className="size-6 text-surface" />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="truncate font-semibold text-ink">{card.name}</h3>
        <p className="truncate text-sm text-ink-muted">
          <span>{card.category}</span>
          <span aria-hidden="true"> · </span>
          <span>{card.locationSummary}</span>
        </p>
        {card.product !== null && (
          <p className="text-sm font-medium text-ink">
            {strings.assistantProduct(productTitle(card.product), priceText(card.product, card.product.currency))}
          </p>
        )}
        {status.kind !== 'none' && (
          <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-ink">
            <OpenStatusBadge status={status} variant="tile" />
          </p>
        )}
      </div>
      {card.whatsappNumber !== null && (
        <WhatsAppIconLink
          businessName={card.name}
          whatsappNumber={card.whatsappNumber}
          outlineClassName="focus-visible:outline-ink"
        />
      )}
    </article>
  );
}
