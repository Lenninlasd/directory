import { useId } from 'react';
import type { Business } from '../../api/businesses.ts';
import type { Clock } from '../../clock.ts';
import { strings } from '../../strings.ts';
import { openStatus } from '../store/openStatus.ts';
import { BusinessTile } from './BusinessTile.tsx';

interface FeaturedSectionProps {
  /** Businesses with a store, already chosen by featuredBusinesses(). */
  businesses: readonly Business[];
  /** In admin mode a tile opens its store page in admin mode. Off unless the directory says so. */
  adminMode?: boolean;
  onOpen: (business: Business, trigger: HTMLElement) => void;
  /** The directory's one clock, for the status of each tile (add-store-open-status design D-7, D-12). */
  clock: Clock;
}

// "Visítalos en su tienda" as a horizontal row (spec 003 FR-6). Renders nothing for an empty list.
export function FeaturedSection({ businesses, adminMode = false, onOpen, clock }: FeaturedSectionProps) {
  const titleId = useId();

  if (businesses.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby={titleId} className="mt-2">
      <div className="mb-3 px-4">
        <h2 id={titleId} className="text-xl font-bold tracking-tight text-ink">
          {strings.featuredTitle}
        </h2>
        <p className="text-sm text-ink-muted">{strings.featuredSubtitle}</p>
      </div>
      {/* Vertical padding keeps the tiles' focus outline from being clipped by the scroll area. */}
      <ul className="flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-2 [scrollbar-width:none]">
        {businesses.map((business) => (
          <li key={business.id} className="w-64 shrink-0 snap-start sm:w-72">
            <BusinessTile
              business={business}
              adminMode={adminMode}
              openStatus={openStatus(business.openingHours, business.closedOn, clock)}
              onOpen={(trigger) => onOpen(business, trigger)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
