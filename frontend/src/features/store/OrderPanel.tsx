import { useId, useLayoutEffect, useRef } from 'react';
import type { CatalogCurrency } from '../../api/catalog.ts';
import { strings } from '../../strings.ts';
import { CloseIcon, TrashIcon } from '../businesses/icons.tsx';
import { buildWhatsappUrl } from '../businesses/whatsapp.ts';
import { productTitle, type OrderLine, type OrderSummary } from './order.ts';
import { orderMessage } from './orderMessage.ts';
import { formatPrice, orderTotalText } from './price.ts';
import { QuantityControl } from './QuantityControl.tsx';
import { eyebrowClassName } from './StoreHeader.tsx';

interface OrderPanelProps {
  businessName: string;
  whatsappNumber: string;
  currency: CatalogCurrency;
  /** In catalog order (`orderLines`). */
  lines: readonly OrderLine[];
  summary: OrderSummary;
  onAdd: (productId: string) => void;
  onRemove: (productId: string) => void;
  onRemoveLine: (productId: string) => void;
  onClear: () => void;
  /** Shows "Cerrar pedido", in the side panel only. */
  onClose?: () => void;
  /**
   * `false` while the store is closed: the "+" of each line adds nothing, and sending is replaced by a disabled
   * button under a notice. "−", remove, and "Vaciar" still work (directory spec, "Store page while closed").
   */
  canOrder: boolean;
}

/** The total, with "+ lo que falta consultar" under it (directory spec, "Store page order panel", scenario "The total"). */
export function OrderTotal({ summary, currency }: { summary: OrderSummary; currency: CatalogCurrency }) {
  const { amount, pending } = orderTotalText(summary, currency);
  return (
    <>
      {amount}
      {pending !== null && <span className="block font-text text-xs font-normal">{pending}</span>}
    </>
  );
}

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso';
const sendClassName = `flex min-h-13 items-center justify-center rounded-full bg-espresso px-6 text-center font-medium text-cream ${focusRing}`;

// directory spec, "Store page order panel"; add-store-page design D-15, D-21, D-24. Rendered in the third column from
// `xl` and in the side panel below it. A line is two rows, the name with the remove button and then the quantity
// control with the amount, so three lines fit on an 800 px tall screen.
export function OrderPanel({
  businessName,
  whatsappNumber,
  currency,
  lines,
  summary,
  onAdd,
  onRemove,
  onRemoveLine,
  onClear,
  onClose,
  canOrder,
}: OrderPanelProps) {
  const closedNoticeId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const removeButtonsRef = useRef(new Map<string, HTMLButtonElement>());
  // The place of a line that left from this panel's own controls. A change made from the catalog leaves it null,
  // so it never pulls focus into the panel (design D-24).
  const leftLineIndexRef = useRef<number | null>(null);

  // design D-24: focus goes to the remove button of the line that took its place, or of the one before it, or to the
  // heading once the order is empty.
  useLayoutEffect(() => {
    const index = leftLineIndexRef.current;
    if (index === null) {
      return;
    }
    leftLineIndexRef.current = null;
    const line = lines[Math.min(index, lines.length - 1)];
    if (line === undefined) {
      headingRef.current?.focus();
    } else {
      removeButtonsRef.current.get(line.product.id)?.focus();
    }
  }, [lines]);

  const removeLineAt = (index: number, productId: string) => {
    leftLineIndexRef.current = index;
    onRemoveLine(productId);
  };
  const removeUnitAt = (index: number, line: OrderLine) => {
    if (line.units === 1) {
      leftLineIndexRef.current = index;
    }
    onRemove(line.product.id);
  };
  const clear = () => {
    leftLineIndexRef.current = 0;
    onClear();
  };

  const hasLines = lines.length > 0;

  return (
    <div className="relative flex max-h-full min-h-0 flex-1 flex-col font-text text-espresso">
      {/* First in the DOM, so showModal() focuses "Cerrar pedido" rather than "Vaciar". */}
      {onClose !== undefined && (
        <button
          type="button"
          onClick={onClose}
          aria-label={strings.closeOrder}
          className={`absolute top-2.5 right-3 grid size-11 place-items-center rounded-full hover:bg-espresso/5 ${focusRing}`}
        >
          <CloseIcon className="size-5" />
        </button>
      )}
      <div className={`flex min-h-16 items-center gap-3 pt-3 pb-2 pl-6 ${onClose === undefined ? 'pr-4' : 'pr-16'}`}>
        <h2 ref={headingRef} tabIndex={-1} className="font-display text-2xl font-normal tracking-tight focus:outline-none">
          {strings.orderTitle}
        </h2>
        {summary.count > 0 && (
          // The key replays the pop each time the count changes.
          <span
            key={summary.count}
            className="grid h-6 min-w-6 place-items-center rounded-full bg-terracotta px-1.5 text-xs font-semibold text-paper tabular-nums motion-safe:animate-pop"
          >
            {summary.count}
          </span>
        )}
        {hasLines && (
          <button
            type="button"
            onClick={clear}
            className={`ml-auto min-h-11 px-2 text-sm text-roast underline decoration-espresso/30 underline-offset-4 hover:text-espresso hover:decoration-espresso ${focusRing}`}
          >
            {strings.clearOrder}
          </button>
        )}
      </div>

      {!hasLines ? (
        <div className="mx-6 mb-6 rounded-xl border border-dashed border-espresso/20 px-6 py-10 text-center">
          <p className="font-display text-lg">{strings.emptyOrderTitle}</p>
          <p className="mt-2 text-sm text-roast">{strings.emptyOrderHint}</p>
        </div>
      ) : (
        <>
          <ul className="min-h-0 flex-1 divide-y divide-hairline overflow-y-auto border-y border-hairline px-6">
            {lines.map((line, index) => {
              const { product, units, amount } = line;
              const title = productTitle(product);
              return (
                <li key={product.id} className="py-3">
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 font-display text-[1.05rem] leading-snug break-words">{title}</p>
                    {/* Negative margins: the 36 to 44 px target does not make the row taller than the name. */}
                    <button
                      ref={(button) => {
                        if (button !== null) {
                          removeButtonsRef.current.set(product.id, button);
                        }
                        return () => {
                          removeButtonsRef.current.delete(product.id);
                        };
                      }}
                      type="button"
                      onClick={() => removeLineAt(index, product.id)}
                      aria-label={strings.removeLineLabel(title)}
                      className={`-my-1.5 -mr-2 grid size-9 shrink-0 place-items-center rounded-full text-roast transition-colors hover:bg-terracotta/10 hover:text-terracotta pointer-coarse:-my-2.5 pointer-coarse:size-11 ${focusRing}`}
                    >
                      <TrashIcon className="size-[1.125rem]" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <QuantityControl
                      compact
                      productTitle={title}
                      units={units}
                      onAdd={() => onAdd(product.id)}
                      onRemove={() => removeUnitAt(index, line)}
                      canAdd={canOrder}
                    />
                    <p className="text-right leading-tight tabular-nums">
                      <span className="block font-semibold">
                        {amount === null ? strings.lineOnRequest : formatPrice(amount, currency)}
                      </span>
                      {product.price !== null && units > 1 && (
                        <span className="block text-xs text-roast">
                          {strings.unitPrice(formatPrice(product.price, currency))}
                        </span>
                      )}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="space-y-3 px-6 pt-4 pb-5">
            <div className="flex items-end justify-between gap-3">
              <span className={`${eyebrowClassName} pb-1 text-roast`}>{strings.totalLabel}</span>
              <span className="text-right font-display text-[1.75rem] leading-tight tracking-tight tabular-nums">
                <OrderTotal summary={summary} currency={currency} />
              </span>
            </div>
            {canOrder ? (
              /* design D-21: a link, so it can also be long-pressed or copied; WhatsApp opens in a new tab or its app,
                 and the page stays open with the same order. A dark button with no glyph ("Order buttons"). */
              <a
                href={buildWhatsappUrl(whatsappNumber, orderMessage(businessName, lines, currency))}
                target="_blank"
                rel="noopener noreferrer"
                className={`${sendClassName} transition-colors hover:bg-espresso/90`}
              >
                {strings.sendOrder}
              </a>
            ) : (
              /* add-store-open-status design D-8: a button with the same text, aria-disabled so it keeps the focus and
                 its place in the tab order, described by the notice above it. */
              <>
                <p id={closedNoticeId} className="text-sm text-roast">
                  {strings.storeClosedNotice}
                </p>
                <button
                  type="button"
                  aria-disabled="true"
                  aria-describedby={closedNoticeId}
                  className={`${sendClassName} w-full cursor-not-allowed opacity-50`}
                >
                  {strings.sendOrder}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
