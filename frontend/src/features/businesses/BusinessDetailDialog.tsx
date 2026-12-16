import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { Business } from '../../api/businesses.ts';
import type { Clock } from '../../clock.ts';
import { strings } from '../../strings.ts';
import { useVisibleArea } from '../../useVisibleArea.ts';
import { OpenStatusBadge } from '../store/OpenStatusBadge.tsx';
import { openStatus, type OpenStatus } from '../store/openStatus.ts';
import { AdminKeyDialog } from './AdminKeyDialog.tsx';
import { getAdminKey, setAdminKey } from './adminKey.ts';
import { CategoryCover } from './CategoryCover.tsx';
import { ClosedTodaySwitch } from './ClosedTodaySwitch.tsx';
import { CloseIcon, ExternalLinkIcon, MagicPencilIcon } from './icons.tsx';
import { instagramLinkText } from './instagram.ts';
import { formatOpeningHours } from './openingHours.ts';
import { OpeningHoursEditor } from './OpeningHoursEditor.tsx';
import { StoreTypeBadge } from './StoreTypeBadge.tsx';
import { websiteLinkText } from './website.ts';
import { WhatsAppButton } from './WhatsAppButton.tsx';

interface BusinessDetailDialogProps {
  /** The open business, looked up in the query data by Directory, or null when closed. */
  business: Business | null;
  /** Called once the dialog has closed, by any means. */
  onClose: () => void;
  /** Admin mode adds the opening hours editing controls (business-editing spec, "Admin mode"). */
  adminMode: boolean;
  /** Directory's clock: the status line and today's date for "Recibir pedidos hoy" (add-store-open-status D-7, D-9). */
  clock: Clock;
}

// Native modal dialog (spec 003 FR-8, plan D-4): the browser provides the focus trap, the inert
// page, and Escape. Bottom sheet on phones, centered from `sm` (AC-8.4). No animation (NFR-9).
export function BusinessDetailDialog({ business, onClose, adminMode, clock }: BusinessDetailDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  // Layout effect, so the dialog opens or closes in the same frame as its content changes.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    if (business !== null && !dialog.open) {
      dialog.showModal();
    } else if (business === null && dialog.open) {
      // A reload removed the open business (AC-8.7).
      dialog.close();
    }
  }, [business]);

  // While the on-screen keyboard is open, the dialog rests on it (business-editing spec, "Hours editor and the
  // on-screen keyboard"). The smaller dialog can leave the text box out of view, so it is scrolled back into it, only
  // when the height changes: the admin can then scroll to "Guardar" (fix-hours-editor-keyboard design D-2).
  const visibleAreaStyle = useVisibleArea();
  const visibleHeight = visibleAreaStyle?.['--visible-height'];
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (visibleHeight !== undefined && focused instanceof HTMLTextAreaElement && dialogRef.current?.contains(focused)) {
      focused.scrollIntoView({ block: 'nearest' });
    }
  }, [visibleHeight]);

  const close = () => dialogRef.current?.close();

  // From the directory's one clock, so the line changes within a minute (add-store-open-status design D-7).
  const status: OpenStatus =
    business === null ? { kind: 'none' } : openStatus(business.openingHours, business.closedOn, clock);

  // Editing state is kept by business id, so it never carries over to another business (design D-14).
  const [editingBusinessId, setEditingBusinessId] = useState<string | null>(null);
  const [savedBusinessId, setSavedBusinessId] = useState<string | null>(null);
  // The business whose "Editar con IA" is waiting for the admin key (design D-19).
  const [keyRequestBusinessId, setKeyRequestBusinessId] = useState<string | null>(null);
  const isEditing = business !== null && editingBusinessId === business.id;

  // The description shows three lines until "Ver más", kept by business id like the editing state
  // (directory spec, "Business description"; import-businesses design D-10).
  const [expandedDescriptionId, setExpandedDescriptionId] = useState<string | null>(null);
  const isDescriptionExpanded = business !== null && expandedDescriptionId === business.id;
  // Measured while limited: a line holds more characters on desktop than on a phone, so the text decides.
  const descriptionRef = useRef<HTMLParagraphElement>(null);
  const [descriptionOverflows, setDescriptionOverflows] = useState(false);
  useLayoutEffect(() => {
    const paragraph = descriptionRef.current;
    if (paragraph !== null && !isDescriptionExpanded) {
      setDescriptionOverflows(paragraph.scrollHeight > paragraph.clientHeight);
    }
  }, [business, isDescriptionExpanded]);

  // When the panel closes, focus goes back to "Editar con IA", since the focused control was removed.
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusToEditButtonRef = useRef(false);
  useEffect(() => {
    if (!isEditing && returnFocusToEditButtonRef.current) {
      returnFocusToEditButtonRef.current = false;
      editButtonRef.current?.focus();
    }
  }, [isEditing]);

  const openEditor = (businessId: string) => {
    setSavedBusinessId(null);
    setEditingBusinessId(businessId);
  };
  // The key is asked for once per tab, in its own dialog, before the panel opens.
  const startEditing = (businessId: string) => {
    if (getAdminKey() === null) {
      setKeyRequestBusinessId(businessId);
    } else {
      openEditor(businessId);
    }
  };
  const continueWithKey = (businessId: string, adminKey: string) => {
    setAdminKey(adminKey);
    setKeyRequestBusinessId(null);
    openEditor(businessId);
  };
  const closeEditor = (savedBusinessIdOrNull: string | null) => {
    returnFocusToEditButtonRef.current = true;
    setEditingBusinessId(null);
    setSavedBusinessId(savedBusinessIdOrNull);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // React passes `close` events up through the component tree, so only act on this dialog's own (D-4).
      onClose={(event) => {
        if (event.target === event.currentTarget) {
          // Closing the dialog closes the panel and stores nothing (business-editing spec, "Canceling").
          setEditingBusinessId(null);
          setSavedBusinessId(null);
          setKeyRequestBusinessId(null);
          setExpandedDescriptionId(null);
          onClose();
        }
      }}
      // The dialog element itself is only hit outside its content, on the backdrop (AC-8.6).
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      style={visibleAreaStyle}
      className="bottom-(--visible-bottom,0px) mx-auto mt-auto mb-0 max-h-[calc(var(--visible-height,100dvh)*0.92)] w-full max-w-lg overflow-hidden rounded-t-3xl bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/50 sm:m-auto sm:rounded-3xl"
    >
      {business !== null && (
        <div className="relative flex max-h-[calc(var(--visible-height,100dvh)*0.92)] flex-col">
          {/* First in the DOM, so showModal() focuses "Cerrar" rather than the WhatsApp link. */}
          <button
            type="button"
            onClick={close}
            aria-label={strings.closeDialogLabel}
            className="absolute top-3 right-3 z-10 grid size-11 place-items-center rounded-full bg-surface text-ink shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <CloseIcon className="size-5" />
          </button>
          <div className="overflow-y-auto">
            {/* Wide and short, so on a 320 px screen the location and WhatsApp stay visible (AC-8.5). */}
            <CategoryCover category={business.category} className="aspect-[2/1] max-h-36 w-full sm:max-h-52" />
            <div className="flex flex-col gap-5 p-5">
              <div className="flex flex-col items-start gap-1">
                <p className="text-sm font-medium text-ink-muted">{business.category}</p>
                <h2 id={titleId} className="text-2xl font-bold tracking-tight break-words">
                  {business.name}
                </h2>
                <StoreTypeBadge hasPhysicalStore={business.hasPhysicalStore} className="mt-1 bg-canvas" />
              </div>
              {/* Between the badge and the rows, limited to three lines so "Ubicación" stays in view at 320 px (AC-8.5).
                  React renders it as text, so markup is never interpreted (directory spec, "Business description"). */}
              {business.description !== null && (
                <div className="flex flex-col items-start gap-1">
                  <p
                    id={descriptionId}
                    ref={descriptionRef}
                    className={`text-sm break-words whitespace-pre-line text-ink ${isDescriptionExpanded ? '' : 'line-clamp-3'}`}
                  >
                    {business.description}
                  </p>
                  {/* One button in both states, so keyboard focus stays on it (design D-10). */}
                  {(descriptionOverflows || isDescriptionExpanded) && (
                    <button
                      type="button"
                      aria-expanded={isDescriptionExpanded}
                      aria-controls={descriptionId}
                      onClick={() => setExpandedDescriptionId(isDescriptionExpanded ? null : business.id)}
                      className="min-h-8 text-sm font-semibold text-ink underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    >
                      {isDescriptionExpanded ? strings.showLessDescription : strings.showMoreDescription}
                    </button>
                  )}
                </div>
              )}
              {/* Rows without data are not rendered (directory spec, "Detail dialog hours and website rows"). */}
              <dl className="flex flex-col gap-3 rounded-2xl border border-border p-4 text-sm">
                <div>
                  <dt className="font-medium text-ink">{strings.locationLabel}</dt>
                  <dd className="break-words text-ink-muted">{business.locationSummary}</dd>
                  {/* Below the location it belongs to (directory spec, "Maps link"; import-businesses design D-10). */}
                  {business.mapsUrl !== null && (
                    <dd className="mt-1">
                      <a
                        href={business.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-ink underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                      >
                        {strings.mapsLinkText}
                        <ExternalLinkIcon className="size-4 shrink-0" />
                      </a>
                    </dd>
                  )}
                </div>
                {/* In admin mode the row always shows, so hours can be added (directory spec, "No hours in admin mode"). */}
                {(business.openingHours.length > 0 || adminMode) && (
                  <div className="grid grid-cols-[1fr_auto] items-center gap-x-3">
                    <dt className="font-medium text-ink">{strings.openingHoursLabel}</dt>
                    {adminMode && !isEditing && (
                      <dd>
                        <button
                          ref={editButtonRef}
                          type="button"
                          onClick={() => startEditing(business.id)}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                        >
                          <MagicPencilIcon className="size-4 text-ai-to" />
                          {strings.editOpeningHours}
                        </button>
                      </dd>
                    )}
                    {/* The status now, above the hours and after "Editar con IA", so the Tab order does not change
                        (directory spec, "Detail dialog hours and website rows"; add-store-open-status design D-10). */}
                    {status.kind !== 'none' && (
                      <dd className="col-span-2 flex items-center gap-2 text-ink">
                        <OpenStatusBadge status={status} variant="dialog" />
                      </dd>
                    )}
                    {business.openingHours.length > 0 ? (
                      formatOpeningHours(business.openingHours).map((line) => (
                        <dd key={line} className="col-span-2 text-ink-muted">
                          {line}
                        </dd>
                      ))
                    ) : (
                      <dd className="col-span-2 text-ink-muted">{strings.noOpeningHours}</dd>
                    )}
                    {adminMode && (
                      <dd className="col-span-2 flex flex-col items-start gap-2 empty:hidden">
                        <AdminKeyDialog
                          open={keyRequestBusinessId === business.id}
                          rejected={false}
                          onSubmit={(adminKey) => continueWithKey(business.id, adminKey)}
                          onClose={() => setKeyRequestBusinessId(null)}
                        />
                        {isEditing && (
                          <OpeningHoursEditor
                            business={business}
                            onCancel={() => closeEditor(null)}
                            onSaved={() => closeEditor(business.id)}
                          />
                        )}
                        <p role="status" className="mt-2 text-ink empty:hidden">
                          {savedBusinessId === business.id ? strings.saved : ''}
                        </p>
                      </dd>
                    )}
                    {/* Under the hours, for a business that takes orders (business-editing spec, "Closed today control").
                        Keyed by business, so its state never carries over to another business. */}
                    {adminMode && business.hasCatalog && (
                      <dd className="col-span-2 mt-2 border-t border-border pt-2">
                        <ClosedTodaySwitch key={business.id} business={business} today={clock.date} />
                      </dd>
                    )}
                  </div>
                )}
                {business.websiteUrl !== null && (
                  <div>
                    <dt className="font-medium text-ink">{strings.websiteLabel}</dt>
                    <dd>
                      <a
                        href={business.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-center gap-1 font-medium break-all text-ink underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                      >
                        {websiteLinkText(business.websiteUrl)}
                        <ExternalLinkIcon className="size-4 shrink-0" />
                      </a>
                    </dd>
                  </div>
                )}
                {/* Last of the rows (directory spec, "Detail dialog hours and website rows"). */}
                {business.instagramUrl !== null && (
                  <div>
                    <dt className="font-medium text-ink">{strings.instagramLabel}</dt>
                    <dd>
                      <a
                        href={business.instagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-center gap-1 font-medium break-all text-ink underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                      >
                        {instagramLinkText(business.instagramUrl)}
                        <ExternalLinkIcon className="size-4 shrink-0" />
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </div>
          {/* Left out while the on-screen keyboard is open, so the text box has its room
              (business-editing spec, "The WhatsApp area"; fix-hours-editor-keyboard design D-4). */}
          {visibleAreaStyle === undefined && (
            <div className="flex border-t border-border p-4">
              {business.whatsappNumber !== null ? (
                <WhatsAppButton whatsappNumber={business.whatsappNumber} />
              ) : (
                <p className="flex-1 py-3 text-center text-sm text-ink-muted">{strings.noWhatsapp}</p>
              )}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
