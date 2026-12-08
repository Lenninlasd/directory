import type { CatalogCurrency, CatalogProduct } from '../../api/catalog.ts';
import type { CatalogItem } from './catalogView.ts';
import { productTitle, type Order } from './order.ts';
import { priceText } from './price.ts';
import { QuantityControl } from './QuantityControl.tsx';

/** The order and its changes, for the quantity controls of the rows. */
export interface Ordering {
  order: Order;
  onAdd: (productId: string) => void;
  onRemove: (productId: string) => void;
  /** `false` while the store is closed: no "+" adds (directory spec, "Store page while closed"). */
  canAdd: boolean;
}

interface ProductItemProps {
  item: CatalogItem;
  currency: CatalogCurrency;
  /** `null` for a business without a valid WhatsApp number, whose rows have no control (scenario "No WhatsApp number"). */
  ordering: Ordering | null;
}

function Control({ product, ordering }: { product: CatalogProduct; ordering: Ordering | null }) {
  if (ordering === null) {
    return null;
  }
  return (
    <QuantityControl
      productTitle={productTitle(product)}
      units={ordering.order[product.id] ?? 0}
      onAdd={() => ordering.onAdd(product.id)}
      onRemove={() => ordering.onRemove(product.id)}
      canAdd={ordering.canAdd}
    />
  );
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
// next to its name; the sizes of a product share its name and show a row each, with a quantity control each. Labels
// and descriptions come from the catalog view.
export function ProductItem({ item, currency, ordering }: ProductItemProps) {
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
        <Control product={first.product} ordering={ordering} />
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
            <Control product={row.product} ordering={ordering} />
          </li>
        ))}
      </ul>
    </li>
  );
}
