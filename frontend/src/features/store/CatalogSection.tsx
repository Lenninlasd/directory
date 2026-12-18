import { useId } from 'react';
import type { CatalogCurrency } from '../../api/catalog.ts';
import type { CatalogSection as CatalogSectionView } from './catalogView.ts';
import type { PhotoEditing } from './PhotoPicker.tsx';
import { ProductItem } from './ProductItem.tsx';
import type { Ordering } from './ProductRowParts.tsx';
import { eyebrowClassName } from './StoreHeader.tsx';

interface CatalogSectionProps {
  section: CatalogSectionView;
  /** The id of the heading row, which the category bar scrolls to and measures (design D-10). */
  anchorId: string;
  currency: CatalogCurrency;
  ordering: Ordering | null;
  /** Whether the products have their square (add-product-photos design D-15). */
  showsPhotos: boolean;
  /** What the squares need to change photos in admin mode, or `null`. */
  photoEditing: PhotoEditing | null;
}

// A section of the catalog (directory spec, "Store page catalog"): its number with two digits, its name as a
// second-level heading, and its count of catalog products, then its parts, each under a third-level heading.
export function CatalogSection({ section, anchorId, currency, ordering, showsPhotos, photoEditing }: CatalogSectionProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="pt-10 md:pt-0 md:pb-14">
      {/* The scroll margin is the height of what sticks above the heading: the top bar and, on phones, the row of
          tabs (design D-14). useActiveSection reads it as the line a heading must reach. */}
      <div id={anchorId} className="flex scroll-mt-28 items-baseline gap-4 border-b border-espresso pb-3 md:scroll-mt-20">
        <span className="font-display text-sm text-terracotta tabular-nums">{section.number}</span>
        <h2
          id={headingId}
          className="min-w-0 font-display text-[clamp(1.875rem,3.6vw,2.75rem)] leading-tight font-normal tracking-tight break-words"
        >
          {section.name}
        </h2>
        <span className="ml-auto shrink-0 text-sm text-roast tabular-nums">{section.count}</span>
      </div>
      {section.parts.map((part) => (
        <div key={part.name ?? ''}>
          {part.name !== null && <h3 className={`${eyebrowClassName} mt-8 mb-1 text-moss`}>{part.name}</h3>}
          <ul className="divide-y divide-hairline">
            {part.items.map((item) => (
              <ProductItem
                key={item.rows[0]?.product.id ?? item.name}
                item={item}
                currency={currency}
                ordering={ordering}
                showsPhotos={showsPhotos}
                photoEditing={photoEditing}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
