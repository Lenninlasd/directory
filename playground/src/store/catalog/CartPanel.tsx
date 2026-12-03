import { CloseIcon, TrashIcon } from '../../icons.tsx';
import { productTitle } from '../commands/operations.ts';
import { formatPrice } from '../format.ts';
import type { CatalogProduct, Currency } from '../types.ts';
import { orderUrl } from './order.ts';
import { Stepper } from './Stepper.tsx';

export interface CartLine {
  product: CatalogProduct;
  units: number;
}

export interface CartSummary {
  count: number;
  total: number;
  hasUnpriced: boolean;
}

export function summarize(lines: CartLine[]): CartSummary {
  return {
    count: lines.reduce((sum, { units }) => sum + units, 0),
    total: lines.reduce((sum, { product, units }) => sum + units * (product.price ?? 0), 0),
    hasUnpriced: lines.some(({ product }) => product.price === null),
  };
}

/** "$ 24.000", "$ 24.000 + lo que falta consultar" or "Precio a consultar". */
export function TotalText({ summary, currency }: { summary: CartSummary; currency: Currency }) {
  const { total, hasUnpriced } = summary;
  if (total === 0 && hasUnpriced) return <>Precio a consultar</>;
  return (
    <>
      {formatPrice(total, currency)}
      {hasUnpriced && <span className="block text-xs font-normal">+ lo que falta consultar</span>}
    </>
  );
}

interface CartPanelProps {
  businessName: string;
  currency: Currency;
  lines: CartLine[];
  onChange: (id: string, by: number) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  /** Shown as a close button when the panel is a drawer. */
  onClose?: (() => void) | undefined;
}

export function CartPanel({ businessName, currency, lines, onChange, onRemove, onClear, onClose }: CartPanelProps) {
  const summary = summarize(lines);

  return (
    <div className="flex max-h-full min-h-0 flex-col">
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <h2 className="text-lg font-semibold">Tu pedido</h2>
        {summary.count > 0 && (
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-sm font-medium tabular-nums">{summary.count}</span>
        )}
        {onClose !== undefined && (
          <button
            onClick={onClose}
            aria-label="Cerrar pedido"
            className="ml-auto grid size-11 place-items-center rounded-full hover:bg-stone-100"
          >
            <CloseIcon className="size-5" />
          </button>
        )}
      </header>

      {lines.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-muted">
          Tu pedido está vacío. Agrega productos con el botón +.
        </p>
      ) : (
        <>
          <ul className="min-h-0 flex-1 divide-y divide-stone-100 overflow-y-auto px-4">
            {lines.map(({ product, units }) => {
              const title = productTitle(product);
              return (
                <li key={product.id} className="py-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium break-words">{title}</p>
                      <p className="text-sm text-ink-muted tabular-nums">
                        {product.price === null ? 'Precio a consultar' : `${formatPrice(product.price, currency)} c/u`}
                      </p>
                    </div>
                    <button
                      onClick={() => onRemove(product.id)}
                      aria-label={`Eliminar ${title} del pedido`}
                      className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-stone-100 hover:text-danger"
                    >
                      <TrashIcon className="size-5" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <Stepper label={title} units={units} onChange={(by) => onChange(product.id, by)} />
                    <p className="font-semibold tabular-nums">
                      {product.price === null ? '—' : formatPrice(units * product.price, currency)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          <footer className="space-y-3 border-t border-border px-4 py-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">Total</span>
              <span className="text-right text-lg font-bold tabular-nums">
                <TotalText summary={summary} currency={currency} />
              </span>
            </div>
            <a
              href={orderUrl(
                businessName,
                lines.map(({ product, units }) => ({ title: productTitle(product), units, price: product.price })),
                currency,
              )}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-12 items-center justify-center rounded-lg bg-whatsapp px-4 font-medium text-white"
            >
              Pedir por WhatsApp
            </a>
            <button onClick={onClear} className="min-h-11 w-full rounded-lg text-sm font-medium text-ink-muted hover:bg-stone-100">
              Vaciar pedido
            </button>
          </footer>
        </>
      )}
    </div>
  );
}
