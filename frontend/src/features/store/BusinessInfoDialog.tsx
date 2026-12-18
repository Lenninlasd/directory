import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Business } from '../../api/businesses.ts';
import { strings } from '../../strings.ts';
import { useDialogAboveKeyboard } from '../../useVisibleArea.ts';
import { ClosedTodaySwitch } from '../businesses/ClosedTodaySwitch.tsx';
import {
  AtSignIcon,
  ClockIcon,
  CloseIcon,
  DeliveryIcon,
  ExternalLinkIcon,
  GlobeIcon,
  MagicPencilIcon,
  PinIcon,
  StoreIcon,
  type IconComponent,
} from '../businesses/icons.tsx';
import { instagramLinkText } from '../businesses/instagram.ts';
import { formatOpeningHours } from '../businesses/openingHours.ts';
import { OpeningHoursEditor } from '../businesses/OpeningHoursEditor.tsx';
import type { RequestAdminKey } from '../businesses/useAdminKeyRequest.ts';
import { useOpeningHoursEditing } from '../businesses/useOpeningHoursEditing.ts';
import { websiteLinkText } from '../businesses/website.ts';
import { WhatsAppButton } from '../businesses/WhatsAppButton.tsx';
import { eyebrowClassName } from './StoreHeader.tsx';

interface BusinessInfoDialogProps {
  business: Business;
  /** "Hoy · …", or `null` for a business without hours, as in the summary (design D-16). */
  todayHours: string | null;
  /** Today's date (`YYYY-MM-DD`) from the page's clock, for "Recibir pedidos hoy" (edit-hours-on-store-page design D-8). */
  today: string;
  /** Admin mode adds the opening hours editing controls (business-editing spec, "Admin mode"). */
  adminMode: boolean;
  /** Opens the key dialog held by the store page, shared with the photo control (add-product-photos design D-27). */
  requestAdminKey: RequestAdminKey;
  open: boolean;
  /** Called once the dialog has closed, by any means. */
  onClose: () => void;
}

const linkClassName =
  'underline decoration-espresso/30 underline-offset-4 transition-colors hover:decoration-espresso focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso';

interface RowProps {
  icon: IconComponent;
  label: string;
  /** A control on the line of the label, at its end. */
  action?: ReactNode;
  children: ReactNode;
}

/**
 * A row of the list: its label with an icon in the `dt`, and its lines as `dd`, indented under the label. The classes
 * of the row reach every `dd`, so one that is placed differently needs its own with `!`.
 */
function Row({ icon: Icon, label, action, children }: RowProps) {
  const hasAction = action !== undefined;
  return (
    <div
      className={`py-4 [&>dd]:pl-6.5 ${hasAction ? 'grid grid-cols-[1fr_auto] items-center gap-x-3 [&>dd]:col-span-2' : ''}`}
    >
      <dt className="mb-1.5 flex items-center gap-2.5 text-roast">
        <Icon className="size-4 shrink-0" />
        <span className={`${eyebrowClassName} text-[0.65rem]`}>{label}</span>
      </dt>
      {hasAction && <dd className="col-span-1! mb-1.5 pl-0!">{action}</dd>}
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
// centered from `sm`, in the store's colors and fonts, with the same rows, texts, and links as the detail dialog, and
// in admin mode with its hours editor (edit-hours-on-store-page design D-4 to D-7).
export function BusinessInfoDialog({
  business,
  todayHours,
  today,
  adminMode,
  requestAdminKey,
  open,
  onClose,
}: BusinessInfoDialogProps) {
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

  const visibleAreaStyle = useDialogAboveKeyboard(dialogRef);
  const isKeyboardOpen = visibleAreaStyle !== undefined;
  const {
    isEditing,
    editButtonRef,
    startEditing,
    editorProps,
    savedMessage,
    reset: resetEditing,
  } = useOpeningHoursEditing(business, requestAdminKey);

  const close = () => dialogRef.current?.close();
  const StoreTypeIcon = business.hasPhysicalStore ? StoreIcon : DeliveryIcon;

  // Above the rows, where it does not scroll. While the on-screen keyboard is open it scrolls with them, so the text
  // box of the hours editor has its room (design D-7).
  const titleBlock = (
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
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // React passes `close` events up through the component tree, so only act on this dialog's own.
      onClose={(event) => {
        if (event.target === event.currentTarget) {
          resetEditing();
          onClose();
        }
      }}
      // The dialog element itself is only hit outside its content, on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      style={visibleAreaStyle}
      className="bottom-(--visible-bottom,0px) mx-auto mt-auto mb-0 max-h-[calc(var(--visible-height,100dvh)*0.92)] w-full max-w-lg overflow-hidden rounded-t-3xl bg-paper p-0 font-text text-espresso shadow-2xl backdrop:bg-espresso/40 sm:m-auto sm:rounded-3xl"
    >
      <div className="relative flex max-h-[calc(var(--visible-height,100dvh)*0.92)] flex-col">
        {/* First in the DOM, so showModal() focuses "Cerrar" rather than the first link. */}
        <button
          type="button"
          onClick={close}
          aria-label={strings.closeDialogLabel}
          // While the title scrolls, the rows pass under the button, so it has a background.
          className={`absolute top-4 right-4 z-10 grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso ${isKeyboardOpen ? 'bg-paper shadow-md' : 'hover:bg-espresso/5'}`}
        >
          <CloseIcon className="size-5" />
        </button>
        {isKeyboardOpen ? null : titleBlock}

        <div className="min-h-0 overflow-y-auto px-6 pb-6">
          {/* In its own place, so the rows keep theirs, and the editor its text and focus. */}
          {isKeyboardOpen && <div className="-mx-6">{titleBlock}</div>}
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
            {/* Today first, as in the summary, then the week (scenario "Hours"). In admin mode the row always shows, so
                hours can be added (scenario "No hours in admin mode"). */}
            {(todayHours !== null || adminMode) && (
              <Row
                icon={ClockIcon}
                label={strings.openingHoursLabel}
                action={
                  adminMode && !isEditing ? (
                    <button
                      ref={editButtonRef}
                      type="button"
                      onClick={startEditing}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-hairline px-3 text-sm font-medium hover:bg-espresso/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso"
                    >
                      <MagicPencilIcon className="size-4 text-ai-to" />
                      {strings.editOpeningHours}
                    </button>
                  ) : undefined
                }
              >
                <dd className={todayHours === null ? 'text-roast' : 'font-medium'}>
                  {todayHours ?? strings.noOpeningHours}
                </dd>
                {formatOpeningHours(business.openingHours).map((line) => (
                  <dd key={line} className="mt-0.5 text-roast">
                    {line}
                  </dd>
                ))}
                {/* As wide as the row, so the text box is as wide as in the detail dialog. */}
                {adminMode && (
                  <dd className="flex flex-col items-start pl-0!">
                    {isEditing && <OpeningHoursEditor business={business} {...editorProps} />}
                    {/* Always rendered, so screen readers announce it. */}
                    <p role="status" className="mt-2 pl-6.5 font-medium empty:hidden">
                      {savedMessage}
                    </p>
                  </dd>
                )}
                {/* Under the hours (business-editing spec, "Closed today control"). Every business with a store page has
                    a catalog, so there is nothing else to check (design D-8). */}
                {adminMode && (
                  <dd className="mt-3 border-t border-hairline pt-2">
                    <ClosedTodaySwitch business={business} today={today} />
                  </dd>
                )}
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

        {/* The directory's button: the official glyph on WhatsApp green ("Official glyph"), with the greeting. Left out
            while the on-screen keyboard is open, so the text box has its room (design D-7). */}
        {!isKeyboardOpen && (
          <div className="flex border-t border-hairline px-6 py-4">
            {business.whatsappNumber !== null ? (
              <WhatsAppButton whatsappNumber={business.whatsappNumber} />
            ) : (
              <p className="flex-1 py-3 text-center text-sm text-roast">{strings.noWhatsapp}</p>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
