import type { CatalogCurrency, CatalogProduct } from '../../api/catalog.ts';
import { productTitle, type Order } from './order.ts';
import { priceText } from './price.ts';
import { QuantityControl } from './QuantityControl.tsx';

// What a catalog row and the product dialog share, in a file of their own so neither imports the other
// (add-product-photos design D-16).

/** The order and its changes, for the quantity controls of the rows and of the product dialog. */
export interface Ordering {
  order: Order;
  onAdd: (productId: string) => void;
  onRemove: (productId: string) => void;
  /** `false` while the store is closed: no "+" adds (directory spec, "Store page while closed"). */
  canAdd: boolean;
  /**
   * The status message of the order's last change, or `''`. The product dialog repeats it, since a modal dialog makes
   * the page's own message unreadable (add-product-photos design D-17).
   */
  announcement: string;
}

interface ControlProps {
  product: CatalogProduct;
  /** `null` for a business without a valid WhatsApp number: no control (scenario "No WhatsApp number"). */
  ordering: Ordering | null;
  /** The "Agregar" button of the product dialog (add-product-photos design D-18). */
  showsAddText?: boolean;
}

/** The quantity control of one catalog product. */
export function Control({ product, ordering, showsAddText = false }: ControlProps) {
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
      showsAddText={showsAddText}
    />
  );
}

/** The price, the price note, or "Precio a consultar" (directory spec, "Store page prices"; design D-9). */
export function Price({ product, currency }: { product: CatalogProduct; currency: CatalogCurrency }) {
  return (
    <span className={`tabular-nums ${product.price === null ? 'text-roast' : 'font-semibold'}`}>
      {priceText(product, currency)}
    </span>
  );
}
