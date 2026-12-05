import { useId, type Ref } from 'react';
import type { CatalogCurrency } from '../../api/catalog.ts';
import { strings } from '../../strings.ts';
import type { OrderSummary } from './order.ts';
import { OrderTotal } from './OrderPanel.tsx';
import { orderTotalLine } from './price.ts';

interface OrderBarProps {
  summary: OrderSummary;
  currency: CatalogCurrency;
  onOpen: () => void;
  /** "Ver pedido", which gets focus back when the side panel closes (design D-15). */
  buttonRef: Ref<HTMLButtonElement>;
}

// directory spec, "Store page order panel", scenario "The bar at the bottom": below `xl`, while the order has units,
// the count, "Ver pedido", and the total, which open the side panel. It rises in, unless the system asks for reduced
// motion. The button is named "Ver pedido"; the count and the total are read from its description, on one line.
export function OrderBar({ summary, currency, onOpen, buttonRef }: OrderBarProps) {
  const descriptionId = useId();

  return (
    <div className="fixed inset-x-4 bottom-4 z-10 motion-safe:animate-rise xl:hidden">
      <button
        ref={buttonRef}
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-describedby={descriptionId}
        className="mx-auto flex min-h-14 w-full max-w-xl items-center gap-3 rounded-full bg-espresso py-2 pr-6 pl-2 text-cream shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso"
      >
        {/* The key replays the pop each time the count changes. */}
        <span
          key={summary.count}
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-terracotta font-semibold text-paper tabular-nums motion-safe:animate-pop"
        >
          {summary.count}
        </span>
        <span className="font-medium">{strings.viewOrder}</span>
        <span aria-hidden="true" className="ml-auto text-right font-display text-lg leading-tight tabular-nums">
          <OrderTotal summary={summary} currency={currency} />
        </span>
      </button>
      <span id={descriptionId} hidden>
        {strings.orderAnnouncement(summary.count, orderTotalLine(summary, currency))}
      </span>
    </div>
  );
}
