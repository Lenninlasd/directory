import { Link, useRouter } from '@tanstack/react-router';
import type { Ref } from 'react';
import type { CatalogCurrency } from '../../api/catalog.ts';
import { isFromDirectory, isPlainClick } from '../../navigation.ts';
import { strings } from '../../strings.ts';
import { adminSearch } from '../businesses/adminMode.ts';
import { ArrowLeftIcon } from '../businesses/icons.tsx';

/** The small uppercase line above a heading, as in the playground store. */
export const eyebrowClassName = 'text-xs font-semibold tracking-[0.18em] uppercase';

/** The width of the store page's content: one column on phones, two from `md`, three from `xl` (design D-14). */
export const storeContainerClassName = 'mx-auto max-w-2xl px-5 md:max-w-6xl xl:max-w-7xl';

// The bar that stays visible while scrolling, 3.5 rem tall (directory spec, "Store page layout"; design D-14). It is
// shown in every state, so the way back is always there.
export function StoreTopBar({ adminMode }: { adminMode: boolean }) {
  const router = useRouter();

  return (
    <header className="sticky top-0 z-20 h-14 border-b border-hairline bg-cream/90 backdrop-blur-md">
      <div className={`flex h-full items-center ${storeContainerClassName}`}>
        {/* directory spec, "Leaving the store page"; design D-3. After a tile, the link goes back in the history, as the
            browser's button does, so it adds no entry. After a direct visit, it opens `/`, or `/?admin` in admin mode
            (edit-hours-on-store-page design D-2). */}
        <Link
          to="/"
          search={adminSearch(adminMode)}
          onClick={(event) => {
            if (isPlainClick(event) && isFromDirectory(router.state.location.state)) {
              // Stops the router's own navigation, which runs after this handler.
              event.preventDefault();
              router.history.back();
            }
          }}
          className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso"
        >
          <ArrowLeftIcon className="size-4 shrink-0" />
          {strings.backToDirectory}
        </Link>
      </div>
    </header>
  );
}

/** The counts and the currency of a catalog with products. */
export interface CatalogFacts {
  productCount: number;
  sectionCount: number;
  currency: CatalogCurrency;
}

interface StoreHeaderProps {
  businessName: string;
  /** Whether an order can reach the business, through a valid WhatsApp number. */
  hasWhatsapp: boolean;
  /** `null` for a business without products, whose header shows only its name. */
  facts: CatalogFacts | null;
  /** The business name, which gets focus when the page opens from a tile (design D-5) and when the side panel closes
   * on an empty order (design D-15). */
  headingRef?: Ref<HTMLHeadingElement>;
}

// directory spec, "Store page header": the line and the text about WhatsApp only when an order can be sent, the count
// of sections only for two or more, and only the name without products. It has no round label (design D-19).
export function StoreHeader({ businessName, hasWhatsapp, facts, headingRef }: StoreHeaderProps) {
  const showsOrderTexts = hasWhatsapp && facts !== null;

  return (
    <div className="pt-10 pb-10 md:pt-16 md:pb-14">
      {showsOrderTexts && <p className={`${eyebrowClassName} mb-4 text-terracotta`}>{strings.onlineOrders}</p>}
      {/* tabIndex -1: the page focuses its main text when it opens from a tile (design D-5). */}
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="max-w-3xl font-display text-[clamp(2.75rem,7vw,5rem)] leading-[0.98] font-light tracking-tight break-words focus:outline-none"
      >
        {businessName}
      </h1>
      {showsOrderTexts && <p className="mt-5 max-w-md text-[1.05rem] leading-relaxed text-roast">{strings.storeIntro}</p>}
      {facts !== null && (
        <ul className="mt-6 flex flex-wrap gap-2 text-sm">
          <li className="rounded-full border border-hairline px-3 py-1">{strings.productCount(facts.productCount)}</li>
          {facts.sectionCount > 1 && (
            <li className="rounded-full border border-hairline px-3 py-1">{strings.sectionCount(facts.sectionCount)}</li>
          )}
          <li className="rounded-full border border-hairline px-3 py-1">{strings.pricesIn[facts.currency]}</li>
        </ul>
      )}
    </div>
  );
}
