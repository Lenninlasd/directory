import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { buildWhatsappUrl } from '../../features/businesses/whatsapp.ts';
import { ClockIcon, CloseIcon, ExternalLinkIcon, GlobeIcon, PinIcon, ScooterIcon, StoreIcon } from '../../icons.tsx';
import { dayOfWeek, formatDay, formatOpeningHours } from '../hours.ts';
import type { StoreBusiness } from '../types.ts';
import { HoverArrow } from './CartPanel.tsx';

// The information of the directory's detail dialog, organized like a delivery app's store page: a short summary
// in the left column (or under the header on phones), and everything else behind "Información del negocio".

const eyebrow = 'text-xs font-semibold tracking-[0.18em] uppercase';
const link = 'underline decoration-espresso/30 underline-offset-4 transition-colors hover:decoration-espresso';

/** "Hoy · 7:00 a. m. – 7:00 p. m.", or null when the business has no hours. */
export function todayHours({ openingHours }: StoreBusiness, now = new Date()): string | null {
  return openingHours.length === 0 ? null : `Hoy · ${formatDay(openingHours, dayOfWeek(now))}`;
}

const storeType = (business: StoreBusiness) => (business.hasPhysicalStore ? 'En tienda' : 'Solo domicilios');
const websiteText = (url: string) => url.replace(/^https:\/\//, '').replace(/\/$/, '');
// The invented links are example.com URLs, so the handle is the last part of the path.
const instagramText = (url: string) => `@${url.split('/').filter(Boolean).at(-1) ?? ''}`;

interface BusinessSummaryProps {
  business: StoreBusiness;
  onMore: () => void;
}

/** Category and store type, address, hours of today, the description, and the button to the rest. */
export function BusinessSummary({ business, onMore }: BusinessSummaryProps) {
  const today = todayHours(business);
  const [expanded, setExpanded] = useState(false);
  const description = useRef<HTMLParagraphElement>(null);
  const descriptionId = useId();
  const [overflows, setOverflows] = useState(false);
  // Measured while clamped: the text decides whether "Más" is needed, as in the directory's dialog.
  useLayoutEffect(() => {
    const paragraph = description.current;
    if (paragraph !== null && !expanded) setOverflows(paragraph.scrollHeight > paragraph.clientHeight);
  }, [business, expanded]);

  return (
    <section aria-label="Información del negocio" className="text-sm">
      <p className="text-roast">
        <span className="font-medium text-espresso">{business.category}</span>
        <span aria-hidden="true"> · </span>
        {storeType(business)}
      </p>
      <ul className="mt-4 space-y-2.5">
        <li className="flex gap-2.5">
          <PinIcon className="mt-px size-4 shrink-0 text-roast" />
          <span className="min-w-0 break-words">{business.locationSummary}</span>
        </li>
        {today !== null && (
          <li className="flex gap-2.5">
            <ClockIcon className="mt-px size-4 shrink-0 text-roast" />
            <span>{today}</span>
          </li>
        )}
      </ul>
      {business.description !== null && (
        <div className="mt-4">
          <p
            id={descriptionId}
            ref={description}
            className={`leading-relaxed break-words whitespace-pre-line text-roast ${expanded ? '' : 'line-clamp-3'}`}
          >
            {business.description}
          </p>
          {(overflows || expanded) && (
            <button
              onClick={() => setExpanded(!expanded)}
              aria-expanded={expanded}
              aria-controls={descriptionId}
              className={`mt-1 min-h-8 font-semibold ${link}`}
            >
              {expanded ? 'Menos' : 'Más'}
            </button>
          )}
        </div>
      )}
      <button
        onClick={onMore}
        className="group mt-5 inline-flex min-h-11 items-center rounded-full border border-hairline bg-paper px-5 font-medium transition-colors hover:border-espresso"
      >
        Información del negocio
        <HoverArrow />
      </button>
    </section>
  );
}

interface BusinessInfoDialogProps {
  business: StoreBusiness;
  open: boolean;
  onClose: () => void;
}

/** Everything the directory's dialog shows, in the store's look. A sheet on phones, centered from `sm`. */
export function BusinessInfoDialog({ business, open, onClose }: BusinessInfoDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const today = todayHours(business);
  const week = formatOpeningHours(business.openingHours);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
    if (!open) return;
    // The page behind does not scroll, as with the directory's dialog.
    document.documentElement.classList.add('overflow-hidden');
    return () => document.documentElement.classList.remove('overflow-hidden');
  }, [open]);

  const close = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && close()}
      className="mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-lg overflow-hidden rounded-t-3xl bg-paper p-0 font-text text-espresso shadow-2xl backdrop:bg-espresso/40 backdrop:backdrop-blur-[2px] sm:m-auto sm:rounded-3xl"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex items-start gap-3 px-6 pt-6 pb-5">
          <div className="min-w-0 flex-1">
            <p className={`${eyebrow} text-terracotta`}>{business.category}</p>
            <h2 id={titleId} className="mt-2 font-display text-3xl leading-tight font-normal tracking-tight break-words">
              {business.name}
            </h2>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-hairline px-3 py-1 text-sm">
              {business.hasPhysicalStore ? <StoreIcon className="size-4" /> : <ScooterIcon className="size-4" />}
              {storeType(business)}
            </p>
          </div>
          <button
            onClick={close}
            aria-label="Cerrar"
            className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-full hover:bg-espresso/5"
          >
            <CloseIcon className="size-5" />
          </button>
        </header>

        <div className="min-h-0 overflow-y-auto px-6 pb-6">
          {business.description !== null && (
            <p className="text-sm leading-relaxed break-words whitespace-pre-line text-roast">{business.description}</p>
          )}
          <dl className="mt-5 divide-y divide-hairline border-y border-hairline text-sm">
            <Row icon={PinIcon} label="Ubicación">
              <dd className="break-words">{business.locationSummary}</dd>
              {business.mapsUrl !== null && (
                <dd className="mt-1">
                  <a href={business.mapsUrl} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 font-medium ${link}`}>
                    Ver en Google Maps
                    <ExternalLinkIcon className="size-3.5" />
                  </a>
                </dd>
              )}
            </Row>
            {today !== null && (
              <Row icon={ClockIcon} label="Horario">
                <dd className="font-medium">{today}</dd>
                {week.map((line) => (
                  <dd key={line} className="mt-0.5 text-roast">
                    {line}
                  </dd>
                ))}
              </Row>
            )}
            {business.websiteUrl !== null && (
              <Row icon={GlobeIcon} label="Página web">
                <dd>
                  <a href={business.websiteUrl} target="_blank" rel="noreferrer" className={`font-medium break-all ${link}`}>
                    {websiteText(business.websiteUrl)}
                  </a>
                </dd>
              </Row>
            )}
            {business.instagramUrl !== null && (
              <Row icon={AtSign} label="Instagram">
                <dd>
                  <a href={business.instagramUrl} target="_blank" rel="noreferrer" className={`font-medium break-all ${link}`}>
                    {instagramText(business.instagramUrl)}
                  </a>
                </dd>
              </Row>
            )}
          </dl>
        </div>

        <footer className="border-t border-hairline px-6 py-4">
          {business.whatsappNumber !== null ? (
            <a
              href={buildWhatsappUrl(business.whatsappNumber)}
              target="_blank"
              rel="noreferrer"
              className="group flex min-h-12 items-center justify-center rounded-full border border-espresso px-6 font-medium transition-colors hover:bg-espresso hover:text-cream"
            >
              Escribir por WhatsApp
              <HoverArrow />
            </a>
          ) : (
            <p className="py-3 text-center text-sm text-roast">Este negocio no tiene WhatsApp registrado</p>
          )}
        </footer>
      </div>
    </dialog>
  );
}

/** A `dl` holds only `dt` and `dd`, so the icon goes inside the `dt`, and the `dd` lines are indented under the label. */
function Row({ icon: Icon, label, children }: { icon: ComponentType<{ className?: string }>; label: string; children: ReactNode }) {
  return (
    <div className="py-4 [&>dd]:pl-6.5">
      <dt className="mb-1.5 flex items-center gap-2.5 text-roast">
        <Icon className="size-4 shrink-0" />
        <span className={`${eyebrow} text-[0.65rem]`}>{label}</span>
      </dt>
      {children}
    </div>
  );
}

/** There is no Instagram icon in icons.tsx, and the brand's logo is not ours to draw. */
function AtSign({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`grid place-items-center font-display leading-none ${className ?? ''}`}>
      @
    </span>
  );
}
