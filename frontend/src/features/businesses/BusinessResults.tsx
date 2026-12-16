import { useId } from 'react';
import type { AssistantProduct } from '../../api/assistant.ts';
import type { Business } from '../../api/businesses.ts';
import type { Clock } from '../../clock.ts';
import { strings } from '../../strings.ts';
import { openStatus } from '../store/openStatus.ts';
import { BusinessTile } from './BusinessTile.tsx';
import { NoResults } from './NoResults.tsx';

interface BusinessResultsProps {
  /** The results, already filtered and in order. */
  businesses: readonly Business[];
  /** The selected category label, or null for "Todos". */
  categoryLabel: string | null;
  /** What the search field holds: it titles the list and is highlighted in the tiles. */
  searchText?: string;
  /** Whether the assistant section is shown above, which leaves no message here when there are no results. */
  isAssistantShown?: boolean;
  /** The product the assistant cites for a business, by business id. */
  citedProducts?: ReadonlyMap<string, AssistantProduct | null>;
  /** In admin mode a tile opens its store page in admin mode. Off unless the directory says so. */
  adminMode?: boolean;
  onOpen: (business: Business, trigger: HTMLElement) => void;
  /** The directory's one clock, for the status of each tile (add-store-open-status design D-7, D-12). */
  clock: Clock;
}

// The full list (spec 003 FR-7): title, a count that screen readers announce, and the tile grid.
export function BusinessResults({
  businesses,
  categoryLabel,
  searchText = '',
  isAssistantShown = false,
  citedProducts,
  adminMode = false,
  onOpen,
  clock,
}: BusinessResultsProps) {
  const titleId = useId();

  if (businesses.length === 0) {
    return isAssistantShown ? null : <NoResults />;
  }

  return (
    <section aria-labelledby={titleId} className="mt-6">
      <div className="mb-3 px-4">
        <h2 id={titleId} className="text-xl font-bold tracking-tight text-ink">
          {searchText.trim() !== '' ? strings.resultsTitle : (categoryLabel ?? strings.allBusinessesTitle)}
        </h2>
        {/* role="status" is polite, so the count is announced after typing pauses (plan R-6). */}
        <p role="status" className="text-sm text-ink-muted">
          {strings.resultCount(businesses.length)}
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-x-4 gap-y-6 px-4 sm:grid-cols-2 lg:grid-cols-3">
        {businesses.map((business) => (
          <li key={business.id} className="min-w-0">
            <BusinessTile
              business={business}
              searchText={searchText}
              adminMode={adminMode}
              openStatus={openStatus(business.openingHours, business.closedOn, clock)}
              citedProduct={citedProducts?.get(business.id) ?? null}
              onOpen={(trigger) => onOpen(business, trigger)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
