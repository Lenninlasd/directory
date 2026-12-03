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
      {hasUnpriced && <span className="block font-text text-xs font-normal opacity-80">+ lo que falta consultar</span>}
    </>
  );
}

/** The arrow that slides in on hover, at the end of the main buttons. Needs `group` on the button. */
export function HoverArrow() {
  return (
    <span
      aria-hidden="true"
      className="inline-block w-0 -translate-x-1.5 overflow-hidden opacity-0 transition-all duration-200 ease-soft group-hover:ml-1 group-hover:w-4 group-hover:translate-x-0 group-hover:opacity-100"
    >
      →
    </span>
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
    <div className="flex max-h-full min-h-0 flex-col font-text text-espresso">
      <header className="flex min-h-16 items-center gap-3 px-6 pt-3 pb-2">
        <h2 className="font-display text-2xl font-normal tracking-tight">Tu pedido</h2>
        {summary.count > 0 && (
          <span
            key={summary.count}
            className="grid h-6 min-w-6 place-items-center rounded-full bg-terracotta px-1.5 text-xs font-semibold text-white tabular-nums motion-safe:animate-pop"
          >
            {summary.count}
          </span>
        )}
        <div className="-mr-2 ml-auto flex items-center">
          {lines.length > 0 && (
            <button
              onClick={onClear}
              className="min-h-11 px-2 text-sm text-roast underline decoration-espresso/30 underline-offset-4 hover:text-espresso hover:decoration-espresso"
            >
              Vaciar
            </button>
          )}
          {onClose !== undefined && (
            <button
              onClick={onClose}
              aria-label="Cerrar pedido"
              className="grid size-11 place-items-center rounded-full hover:bg-espresso/5"
            >
              <CloseIcon className="size-5" />
            </button>
          )}
        </div>
      </header>

      {lines.length === 0 ? (
        <div className="mx-6 mb-6 rounded-xl border border-dashed border-espresso/20 px-6 py-10 text-center">
          <p className="font-display text-lg italic">Aún no has elegido nada.</p>
          <p className="mt-2 text-sm text-roast">Toca + en cualquier producto para empezar tu pedido.</p>
        </div>
      ) : (
        <>
          <ul className="min-h-0 flex-1 divide-y divide-hairline overflow-y-auto border-y border-hairline px-6">
            {lines.map(({ product, units }) => {
              const title = productTitle(product);
              return (
                <li key={product.id} className="py-3">
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 font-display text-[1.05rem] leading-snug break-words">{title}</p>
                    {/* Negative margins: the 36-44px target does not make the row taller than the name. */}
                    <button
                      onClick={() => onRemove(product.id)}
                      aria-label={`Eliminar ${title} del pedido`}
                      className="-my-1.5 -mr-2 grid size-9 shrink-0 place-items-center rounded-full text-roast transition-colors hover:bg-terracotta/10 hover:text-terracotta pointer-coarse:-my-2.5 pointer-coarse:size-11"
                    >
                      <TrashIcon className="size-[1.125rem]" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <Stepper compact label={title} units={units} onChange={(by) => onChange(product.id, by)} />
                    <p className="text-right leading-tight tabular-nums">
                      <span className="block font-semibold">
                        {product.price === null ? 'A consultar' : formatPrice(units * product.price, currency)}
                      </span>
                      {product.price !== null && units > 1 && (
                        <span className="block text-xs text-roast">{formatPrice(product.price, currency)} c/u</span>
                      )}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          <footer className="space-y-3 px-6 pt-4 pb-5">
            <div className="flex items-end justify-between gap-3">
              <span className="pb-1 text-xs font-semibold tracking-[0.18em] text-roast uppercase">Total</span>
              <span className="text-right font-display text-[1.75rem] leading-tight tracking-tight tabular-nums">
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
              className="group flex min-h-13 items-center justify-center rounded-full bg-espresso px-6 font-medium text-cream transition-colors hover:bg-black"
            >
              Enviar pedido por WhatsApp
              <HoverArrow />
            </a>
          </footer>
        </>
      )}
    </div>
  );
}
