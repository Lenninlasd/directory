import type { CatalogCurrency, CatalogProduct } from '../../api/catalog.ts';
import type { CatalogItem } from './catalogView.ts';
import { priceText } from './price.ts';

interface ProductItemProps {
  item: CatalogItem;
  currency: CatalogCurrency;
}

/** The price, the price note, or "Precio a consultar" (directory spec, "Store page prices"; design D-9). */
function Price({ product, currency }: { product: CatalogProduct; currency: CatalogCurrency }) {
  return (
    <span className={`tabular-nums ${product.price === null ? 'text-roast' : 'font-semibold'}`}>
      {priceText(product, currency)}
    </span>
  );
}

// One product of the catalog (directory spec, "Store page catalog"; design D-8). A product alone shows its variant
// next to its name; the sizes of a product share its name and show a row each. Labels and descriptions come from
// the catalog view. Task 4.5 adds the quantity controls.
export function ProductItem({ item, currency }: ProductItemProps) {
  const [first] = item.rows;
  if (first === undefined) {
    return null;
  }

  if (item.rows.length === 1) {
    return (
      <li className="flex items-start gap-5 py-6">
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl leading-snug break-words">
            {item.name}
            {first.label !== null && <span className="font-text text-sm text-roast"> · {first.label}</span>}
          </p>
          {item.description !== null && (
            <p className="mt-1.5 max-w-prose text-sm leading-relaxed break-words text-roast">{item.description}</p>
          )}
          <p className="mt-2.5 text-[0.95rem]">
            <Price product={first.product} currency={currency} />
          </p>
        </div>
      </li>
    );
  }

  return (
    <li className="py-6">
      <p className="font-display text-xl leading-snug break-words">{item.name}</p>
      {item.description !== null && (
        <p className="mt-1.5 max-w-prose text-sm leading-relaxed break-words text-roast">{item.description}</p>
      )}
      <ul className="mt-3 space-y-2">
        {item.rows.map((row) => (
          <li key={row.product.id} className="flex items-center gap-4">
            <div className="min-w-0 flex-1 text-sm break-words">
              <p>
                <span>{row.label ?? item.name}</span>{' '}
                {/* Real spaces around it, so a screen reader does not join the label and the price. Roast, not
                    hairline: the hairline color draws only rules, never text (design D-12). */}
                <span className="text-roast" aria-hidden="true">
                  —
                </span>{' '}
                <Price product={row.product} currency={currency} />
              </p>
              {row.description !== null && <p className="mt-0.5 text-roast">{row.description}</p>}
            </div>
          </li>
        ))}
      </ul>
    </li>
  );
}
