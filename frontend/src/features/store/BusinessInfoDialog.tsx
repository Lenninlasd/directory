import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Business } from '../../api/businesses.ts';
import { strings } from '../../strings.ts';
import {
  AtSignIcon,
  ClockIcon,
  CloseIcon,
  DeliveryIcon,
  ExternalLinkIcon,
  GlobeIcon,
  PinIcon,
  StoreIcon,
  type IconComponent,
} from '../businesses/icons.tsx';
import { instagramLinkText } from '../businesses/instagram.ts';
import { formatOpeningHours } from '../businesses/openingHours.ts';
import { websiteLinkText } from '../businesses/website.ts';
import { WhatsAppButton } from '../businesses/WhatsAppButton.tsx';
import { eyebrowClassName } from './StoreHeader.tsx';

interface BusinessInfoDialogProps {
  business: Business;
  /** "Hoy · …", or `null` for a business without hours, as in the summary (design D-16). */
  todayHours: string | null;
  open: boolean;
  /** Called once the dialog has closed, by any means. */
  onClose: () => void;
}

const linkClassName =
  'underline decoration-espresso/30 underline-offset-4 transition-colors hover:decoration-espresso focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso';

/** A row of the list: its label with an icon in the `dt`, and its lines as `dd`, indented under the label. */
function Row({ icon: Icon, label, children }: { icon: IconComponent; label: string; children: ReactNode }) {
  return (
    <div className="py-4 [&>dd]:pl-6.5">
      <dt className="mb-1.5 flex items-center gap-2.5 text-roast">
        <Icon className="size-4 shrink-0" />
        <span className={`${eyebrowClassName} text-[0.65rem]`}>{label}</span>
      </dt>
      {children}
    </div>
  );
}

function ExternalLink({ href, children, className = '' }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`font-medium ${linkClassName} ${className}`}>
      {children}
    </a>
  );
}

// directory spec, "Store page information dialog"; add-store-page design D-17. A native modal dialog, like the
// directory's detail dialog: the browser gives the focus trap, Escape, and the inert page. A sheet on phones and
// centered from `sm`, in the store's colors and fonts, with the same rows, texts, and links as the detail dialog.
export function BusinessInfoDialog({ business, todayHours, open, onClose }: BusinessInfoDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Layout effect, so the dialog opens or closes in the same frame as its state changes.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // The page behind it does not scroll, with the class of the directory's dialog (index.css keeps the gutter).
  useEffect(() => {
    if (!open) {
      return;
    }
    document.documentElement.classList.add('overflow-hidden');
    return () => document.documentElement.classList.remove('overflow-hidden');
  }, [open]);

  const close = () => dialogRef.current?.close();
  const StoreTypeIcon = business.hasPhysicalStore ? StoreIcon : DeliveryIcon;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // React passes `close` events up through the component tree, so only act on this dialog's own.
      onClose={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      // The dialog element itself is only hit outside its content, on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      className="mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-lg overflow-hidden rounded-t-3xl bg-paper p-0 font-text text-espresso shadow-2xl backdrop:bg-espresso/40 sm:m-auto sm:rounded-3xl"
    >
      <div className="relative flex max-h-[92dvh] flex-col">
        {/* First in the DOM, so showModal() focuses "Cerrar" rather than the first link. */}
        <button
          type="button"
          onClick={close}
          aria-label={strings.closeDialogLabel}
          className="absolute top-4 right-4 grid size-11 place-items-center rounded-full hover:bg-espresso/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso"
        >
          <CloseIcon className="size-5" />
        </button>
        <div className="px-6 pt-6 pb-5 pr-16">
          <p className={`${eyebrowClassName} text-terracotta`}>{business.category}</p>
          <h2 id={titleId} className="mt-2 font-display text-3xl leading-tight font-normal tracking-tight break-words">
            {business.name}
          </h2>
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-hairline px-3 py-1 text-sm">
            <StoreTypeIcon className="size-4 shrink-0" />
            {business.hasPhysicalStore ? strings.inStore : strings.deliveryOnly}
          </p>
        </div>

        <div className="min-h-0 overflow-y-auto px-6 pb-6">
          {/* The whole description, as text, so markup is never interpreted (directory spec, "Business description"). */}
          {business.description !== null && (
            <p className="mb-5 text-sm leading-relaxed break-words whitespace-pre-line text-roast">{business.description}</p>
          )}
          {/* Rows without data are not rendered. */}
          <dl className="divide-y divide-hairline border-y border-hairline text-sm">
            <Row icon={PinIcon} label={strings.locationLabel}>
              <dd className="break-words">{business.locationSummary}</dd>
              {business.mapsUrl !== null && (
                <dd className="mt-1">
                  <ExternalLink href={business.mapsUrl} className="inline-flex items-center gap-1">
                    {strings.mapsLinkText}
                    <ExternalLinkIcon className="size-3.5 shrink-0" />
                  </ExternalLink>
                </dd>
              )}
            </Row>
            {/* Today first, as in the summary, then the week (scenario "Hours"). */}
            {todayHours !== null && (
              <Row icon={ClockIcon} label={strings.openingHoursLabel}>
                <dd className="font-medium">{todayHours}</dd>
                {formatOpeningHours(business.openingHours).map((line) => (
                  <dd key={line} className="mt-0.5 text-roast">
                    {line}
                  </dd>
                ))}
              </Row>
            )}
            {business.websiteUrl !== null && (
              <Row icon={GlobeIcon} label={strings.websiteLabel}>
                <dd>
                  <ExternalLink href={business.websiteUrl} className="break-all">
                    {websiteLinkText(business.websiteUrl)}
                  </ExternalLink>
                </dd>
              </Row>
            )}
            {business.instagramUrl !== null && (
              <Row icon={AtSignIcon} label={strings.instagramLabel}>
                <dd>
                  <ExternalLink href={business.instagramUrl} className="break-all">
                    {instagramLinkText(business.instagramUrl)}
                  </ExternalLink>
                </dd>
              </Row>
            )}
          </dl>
        </div>

        {/* The directory's button: the official glyph on WhatsApp green ("Official glyph"), with the greeting. */}
        <div className="flex border-t border-hairline px-6 py-4">
          {business.whatsappNumber !== null ? (
            <WhatsAppButton whatsappNumber={business.whatsappNumber} />
          ) : (
            <p className="flex-1 py-3 text-center text-sm text-roast">{strings.noWhatsapp}</p>
          )}
        </div>
      </div>
    </dialog>
  );
}
