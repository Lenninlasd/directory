import type { CatalogCurrency } from '../../api/catalog.ts';
import { strings } from '../../strings.ts';
import { orderSummary, productTitle, type OrderLine } from './order.ts';
import { formatPrice } from './price.ts';

/**
 * The WhatsApp message of an order: the business name, one line per order line in catalog order, and the
 * total, with WhatsApp's `*` for bold (directory spec, "Store page order message"; add-store-page design D-21).
 * A product with no price is written "precio a consultar", even when it has a price note, so the business
 * answers with a price.
 */
export function orderMessage(businessName: string, lines: readonly OrderLine[], currency: CatalogCurrency): string {
  const { total, hasUnpriced } = orderSummary(lines);
  const totalLine =
    total === null
      ? strings.orderMessageTotal(strings.orderMessagePriceOnRequest)
      : `${strings.orderMessageTotal(formatPrice(total, currency))}${hasUnpriced ? ` ${strings.orderPending}` : ''}`;
  return [
    strings.orderMessageGreeting(businessName),
    '',
    ...lines.map(({ product, units, amount }) =>
      strings.orderMessageLine(
        units,
        productTitle(product),
        amount === null ? strings.orderMessagePriceOnRequest : formatPrice(amount, currency),
      ),
    ),
    '',
    totalLine,
  ].join('\n');
}
