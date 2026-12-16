import type { AssistantProduct } from '../../api/assistant.ts';
import type { Business } from '../../api/businesses.ts';
import { strings } from '../../strings.ts';
import { OpenStatusBadge } from '../store/OpenStatusBadge.tsx';
import type { OpenStatus } from '../store/openStatus.ts';
import { productTitle } from '../store/order.ts';
import { priceText } from '../store/price.ts';
import { CategoryCover } from './CategoryCover.tsx';
import { highlightSegments } from './highlight.ts';
import { OpenBusinessControl } from './OpenBusinessControl.tsx';
import { StoreTypeBadge } from './StoreTypeBadge.tsx';
import { WhatsAppIconLink } from './WhatsAppButton.tsx';

interface BusinessTileProps {
  business: Business;
  /** Highlighted in the name and the category (directory spec, "Search", scenario "Highlight"). */
  searchText?: string;
  /** In admin mode a tile opens its store page in admin mode (directory spec, "Business tile", scenario "Admin mode"). */
  adminMode?: boolean;
  /** Called with the control that was activated (OpenBusinessControl). */
  onOpen: (trigger: HTMLElement) => void;
  /** The status now, from the directory's clock, shown on every tile (directory spec, "Business tile", "Open status"). */
  openStatus?: OpenStatus;
  /** The product the assistant cites for this business (directory spec, "Business tile", scenario "Cited product"). */
  citedProduct?: AssistantProduct | null;
}

const NO_STATUS: OpenStatus = { kind: 'none' };

/**
 * A light pill at the top right of the cover: the "Catálogo" label with its status, or the status alone on a tile
 * without a catalog, so every tile puts the status in the same place (add-store-open-status design D-10, D-12).
 */
const coverPillClassName =
  'absolute top-2 right-2 inline-flex items-center gap-1.5 rounded-full bg-surface px-2 py-1 text-xs font-medium text-ink shadow-sm';

function HighlightedText({ text, searchText }: { text: string; searchText: string }) {
  return highlightSegments(text, searchText).map((segment, index) =>
    segment.isMatch ? (
      <mark key={index} className="bg-highlight text-inherit">
        {segment.text}
      </mark>
    ) : (
      segment.text
    ),
  );
}

// Spec 003 FR-5, plan D-9: a stretched control covers the tile, and the WhatsApp link is stacked above it, since a
// link cannot sit inside a button or another link. Shows only the attributes of AC-5.1 and AC-5.2 (AC-5.8), the "Catálogo" label, the open status,
// and the product the assistant cites.
export function BusinessTile({
  business,
  searchText = '',
  adminMode = false,
  onOpen,
  openStatus = NO_STATUS,
  citedProduct = null,
}: BusinessTileProps) {
  return (
    <article className="group relative min-w-0">
      <OpenBusinessControl business={business} adminMode={adminMode} onOpen={onOpen} />
      <CategoryCover category={business.category} className="aspect-video rounded-xl">
        <StoreTypeBadge
          hasPhysicalStore={business.hasPhysicalStore}
          className="absolute top-2 left-2 bg-surface shadow-sm"
        />
        {/* Ink on a light pill, like the store type badge, in admin mode as well ("Catalog label"). The status sits
            inside it after a thin rule, so the cover gains no new element (add-store-open-status design D-10). A tile
            without a catalog shows the status alone in the same pill (design D-12). */}
        {business.hasCatalog ? (
          <span className={coverPillClassName}>
            <span>{strings.catalogBadge}</span>
            {openStatus.kind !== 'none' && (
              <>
                <span aria-hidden="true" className="h-3 w-px bg-border" />
                <OpenStatusBadge status={openStatus} variant="tile" />
              </>
            )}
          </span>
        ) : (
          openStatus.kind !== 'none' && (
            <span className={coverPillClassName}>
              <OpenStatusBadge status={openStatus} variant="tile" />
            </span>
          )
        )}
        {business.whatsappNumber !== null && (
          <div className="absolute right-2 bottom-2">
            <WhatsAppIconLink businessName={business.name} whatsappNumber={business.whatsappNumber} />
          </div>
        )}
      </CategoryCover>
      <div className="mt-2 min-w-0">
        <h3 className="truncate font-semibold text-ink">
          <HighlightedText text={business.name} searchText={searchText} />
        </h3>
        <p className="truncate text-sm text-ink-muted">
          <span>
            <HighlightedText text={business.category} searchText={searchText} />
          </span>
          <span aria-hidden="true"> · </span>
          <span>{business.locationSummary}</span>
        </p>
        {citedProduct !== null && (
          <p className="text-sm font-medium break-words text-ink">
            {strings.assistantProduct(productTitle(citedProduct), priceText(citedProduct, citedProduct.currency))}
          </p>
        )}
      </div>
    </article>
  );
}
