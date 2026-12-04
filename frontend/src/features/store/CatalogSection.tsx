import { useId } from 'react';
import type { CatalogCurrency } from '../../api/catalog.ts';
import type { CatalogSection as CatalogSectionView } from './catalogView.ts';
import { ProductItem } from './ProductItem.tsx';
import { eyebrowClassName } from './StoreHeader.tsx';

interface CatalogSectionProps {
  section: CatalogSectionView;
  currency: CatalogCurrency;
}

// A section of the catalog (directory spec, "Store page catalog"): its number with two digits, its name as a
// second-level heading, and its count of catalog products, then its parts, each under a third-level heading.
export function CatalogSection({ section, currency }: CatalogSectionProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="pt-10 md:pt-0 md:pb-14">
      <div className="flex items-baseline gap-4 border-b border-espresso pb-3">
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
              <ProductItem key={item.rows[0]?.product.id ?? item.name} item={item} currency={currency} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
