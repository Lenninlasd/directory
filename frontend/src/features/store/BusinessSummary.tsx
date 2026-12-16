import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { Business } from '../../api/businesses.ts';
import { strings } from '../../strings.ts';
import { ClockIcon, PinIcon } from '../businesses/icons.tsx';
import { OpenStatusBadge } from './OpenStatusBadge.tsx';
import type { OpenStatus } from './openStatus.ts';

interface BusinessSummaryProps {
  business: Business;
  /** The status now, from StorePage's clock (directory spec, "Store open status"). */
  openStatus: OpenStatus;
  /** "Hoy · …", or `null` for a business without hours (design D-16). */
  todayHours: string | null;
  /** Opens the information dialog; the button is passed so focus can go back to it (design D-17). */
  onOpenInfo: (trigger: HTMLButtonElement) => void;
}

const linkClassName =
  'underline decoration-espresso/30 underline-offset-4 transition-colors hover:decoration-espresso focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso';

// directory spec, "Store page business summary": the category and store type, the location, the status, the hours of
// today, the description in three lines, and the button to the rest. A field without data is left out. StorePage
// renders it twice, in the left column and under the header on phones, and CSS shows one (design D-14).
export function BusinessSummary({ business, openStatus, todayHours, onOpenInfo }: BusinessSummaryProps) {
  const descriptionId = useId();
  const [isExpanded, setIsExpanded] = useState(false);
  // design D-18: measured while limited, so the text decides whether "Más" is needed, as in the detail dialog.
  const descriptionRef = useRef<HTMLParagraphElement>(null);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const paragraph = descriptionRef.current;
    if (paragraph !== null && !isExpanded) {
      setOverflows(paragraph.scrollHeight > paragraph.clientHeight);
    }
  }, [business.description, isExpanded]);

  return (
    <section aria-label={strings.businessInfo} className="text-sm">
      <p className="text-roast">
        <span className="font-medium text-espresso">{business.category}</span>
        <span aria-hidden="true"> · </span>
        {business.hasPhysicalStore ? strings.inStore : strings.deliveryOnly}
      </p>
      <ul className="mt-4 space-y-2.5">
        <li className="flex gap-2.5">
          <PinIcon className="mt-px size-4 shrink-0 text-roast" />
          <span className="min-w-0 break-words">{business.locationSummary}</span>
        </li>
        {/* add-store-open-status design D-10: a line of its own, above the hours. The dot sits in the icon column. */}
        {openStatus.kind !== 'none' && (
          <li className="flex items-center gap-3.5 pl-1">
            <OpenStatusBadge status={openStatus} variant="storePage" />
          </li>
        )}
        {todayHours !== null && (
          <li className="flex gap-2.5">
            <ClockIcon className="mt-px size-4 shrink-0 text-roast" />
            <span>{todayHours}</span>
          </li>
        )}
      </ul>
      {/* React renders the description as text, so markup is never interpreted (directory spec, "Business description"). */}
      {business.description !== null && (
        <div className="mt-4">
          <p
            id={descriptionId}
            ref={descriptionRef}
            className={`leading-relaxed break-words whitespace-pre-line text-roast ${isExpanded ? '' : 'line-clamp-3'}`}
          >
            {business.description}
          </p>
          {/* One button in both states, so keyboard focus stays on it. */}
          {(overflows || isExpanded) && (
            <button
              type="button"
              aria-expanded={isExpanded}
              aria-controls={descriptionId}
              onClick={() => setIsExpanded(!isExpanded)}
              className={`mt-1 min-h-8 font-semibold ${linkClassName}`}
            >
              {isExpanded ? strings.showLess : strings.showMore}
            </button>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={(event) => onOpenInfo(event.currentTarget)}
        className="mt-5 inline-flex min-h-11 items-center rounded-full border border-hairline bg-paper px-5 font-medium transition-colors hover:border-espresso focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso"
      >
        {strings.businessInfo}
      </button>
    </section>
  );
}
