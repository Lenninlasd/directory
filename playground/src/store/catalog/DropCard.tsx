import { formatDay, formatDayAndHour, formatPrice } from '../format.ts';
import type { Currency, Drop } from '../types.ts';
import { HoverArrow } from './CartPanel.tsx';
import { orderUrl } from './order.ts';

interface DropCardProps {
  drop: Drop;
  businessName: string;
  currency: Currency;
}

export function DropCard({ drop, businessName, currency }: DropCardProps) {
  const open = drop.status === 'open' && new Date(drop.deadline) > new Date();
  return (
    <article
      className={`rounded-2xl p-6 md:p-8 ${open ? 'bg-sage text-espresso' : 'border border-hairline text-roast'}`}
    >
      <p className="text-xs font-semibold tracking-[0.18em] uppercase">
        <span className={open ? 'text-terracotta' : ''}>Tanda</span> · {formatDay(drop.date)}
      </p>
      <div className="mt-3 flex items-baseline justify-between gap-4">
        <h2 className="min-w-0 font-display text-3xl leading-tight font-normal tracking-tight break-words">
          {drop.name}
        </h2>
        <p className="shrink-0 font-display text-2xl tabular-nums">{formatPrice(drop.price, currency)}</p>
      </div>
      <p className={`mt-2 text-sm ${open ? 'text-moss' : ''}`}>
        {open ? `${drop.units} unidades · pedidos hasta el ${formatDayAndHour(drop.deadline)}` : 'Pedidos cerrados'}
      </p>
      {open && (
        <a
          href={orderUrl(
            businessName,
            [{ title: `${drop.name} (tanda del ${formatDay(drop.date)})`, units: 1, price: drop.price }],
            currency,
          )}
          target="_blank"
          rel="noreferrer"
          className="group mt-5 inline-flex min-h-12 items-center justify-center rounded-full bg-espresso px-6 font-medium text-cream transition-colors hover:bg-black"
        >
          Pedir por WhatsApp
          <HoverArrow />
        </a>
      )}
    </article>
  );
}
