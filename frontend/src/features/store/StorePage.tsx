import { Link } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CatalogNotFoundError } from '../../api/catalog.ts';
import { strings } from '../../strings.ts';
import { useBusinesses } from '../businesses/useBusinesses.ts';
import { BusinessInfoDialog } from './BusinessInfoDialog.tsx';
import { BusinessSummary } from './BusinessSummary.tsx';
import { buildCatalogView } from './catalogView.ts';
import { CatalogSection } from './CatalogSection.tsx';
import { StoreHeader, storeContainerClassName, StoreTopBar, type CatalogFacts } from './StoreHeader.tsx';
import { todayHours } from './todayHours.ts';
import { isBusinessId, useCatalog } from './useCatalog.ts';

interface StorePageProps {
  /** The `{id}` of the address, as written: it may not be a UUID (directory spec, "Store page states"). */
  businessId: string;
}

/** Whether a query has no data yet and is still loading it, a retry after an error included. */
function isLoading(query: { data: unknown; isPending: boolean; isFetching: boolean }): boolean {
  return query.data === undefined && (query.isPending || query.isFetching);
}

/**
 * Sets the browser title and returns the one it replaced. Outside the component, since the React Compiler's lint
 * refuses a write to a global inside one, even in an effect.
 */
function replaceDocumentTitle(title: string): string {
  const previousTitle = document.title;
  document.title = title;
  return previousTitle;
}

const buttonClassName =
  'inline-flex min-h-11 items-center rounded-full bg-espresso px-5 font-medium text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso';

// The store page of a business (directory spec, "Store page states"; add-store-page design D-7, D-13). The business
// comes from the directory's list, in the same cache, and the catalog from its own query. It always shows one of the
// page, "Cargando…", the not-found message, or the load error.
export function StorePage({ businessId }: StorePageProps) {
  const businesses = useBusinesses();
  const catalog = useCatalog(businessId);
  const business = businesses.data?.find((candidate) => candidate.id === businessId) ?? null;
  const businessName = business?.name ?? null;
  const sections = useMemo(() => buildCatalogView(catalog.data?.products ?? []), [catalog.data]);
  // The day of the visit, read once: the page does not change its hours while it stays open (design D-16).
  const [visitDate] = useState(() => new Date());
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  // The summary is rendered twice, so the button that opened the dialog is kept to give focus back to it.
  const infoOpenerRef = useRef<HTMLButtonElement | null>(null);

  // add-store-page design D-23: index.html holds the directory's title, which comes back when the page closes.
  useEffect(() => {
    if (businessName === null) {
      return;
    }
    const previousTitle = replaceDocumentTitle(strings.storePageTitle(businessName));
    return () => {
      replaceDocumentTitle(previousTitle);
    };
  }, [businessName]);

  const isNotFound =
    !isBusinessId(businessId) ||
    catalog.error instanceof CatalogNotFoundError ||
    (businesses.data !== undefined && business === null);

  const openInfo = (trigger: HTMLButtonElement) => {
    infoOpenerRef.current = trigger;
    setIsInfoOpen(true);
  };
  // design D-17: focus goes back explicitly, since Safari does not focus a button on click (archived plan 003, D-5).
  const closeInfo = () => {
    setIsInfoOpen(false);
    infoOpenerRef.current?.focus();
    infoOpenerRef.current = null;
  };

  // "Reintentar" loads both again (scenario "Load error"). A query with data refetches in the background.
  const retry = () => {
    void businesses.refetch();
    void catalog.refetch();
  };

  // tabIndex -1 on the main text of each state: task 5.1 focuses it when the page opens from a tile (design D-5).
  let content;
  if (isNotFound) {
    // Shown at once: a 404 is never retried and an id that is not a UUID is never sent (design D-7).
    content = (
      <div className="flex flex-col items-start gap-4 py-10">
        <h1 tabIndex={-1} className="font-display text-3xl font-normal tracking-tight focus:outline-none">
          {strings.storeNotFound}
        </h1>
        <Link to="/" className={buttonClassName}>
          {strings.viewAllBusinesses}
        </Link>
      </div>
    );
  } else if (isLoading(businesses) || isLoading(catalog)) {
    content = (
      <p role="status" tabIndex={-1} className="py-10 text-roast focus:outline-none">
        {strings.loading}
      </p>
    );
  } else if (business === null || catalog.data === undefined) {
    // Shows only the friendly message, never the error details, as the directory does (spec 001 AC-6.4).
    content = (
      <div role="alert" className="flex flex-col items-start gap-3 py-10">
        <p tabIndex={-1} className="text-terracotta focus:outline-none">
          {strings.catalogLoadError}
        </p>
        <button type="button" onClick={retry} className={buttonClassName}>
          {strings.retry}
        </button>
      </div>
    );
  } else {
    const { currency, products } = catalog.data;
    const facts: CatalogFacts | null =
      currency !== null && products.length > 0
        ? { productCount: products.length, sectionCount: sections.length, currency }
        : null;
    const today = todayHours(business.openingHours, visitDate);
    // design D-14: rendered twice, in the left column from `md` and under the header on phones. CSS shows one.
    const summary = <BusinessSummary business={business} todayHours={today} onOpenInfo={openInfo} />;

    content = (
      <>
        <StoreHeader businessName={business.name} hasWhatsapp={business.whatsappNumber !== null} facts={facts} />
        <div className="md:grid md:grid-cols-[16rem_minmax(0,1fr)] md:gap-10">
          {/* Keeps the grid's stretch, so it is as tall as the row and the category bar can stick inside it (D-14). */}
          <aside className="hidden md:block">{summary}</aside>
          <div className="min-w-0">
            <div className="pb-10 md:hidden">{summary}</div>
            {facts === null ? (
              <p className="text-roast">{strings.noCatalog}</p>
            ) : (
              sections.map((section) => (
                <CatalogSection key={section.name} section={section} currency={facts.currency} />
              ))
            )}
          </div>
        </div>
        <BusinessInfoDialog business={business} todayHours={today} open={isInfoOpen} onClose={closeInfo} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-cream pb-20 font-text text-espresso">
      <StoreTopBar />
      <main className={storeContainerClassName}>{content}</main>
    </div>
  );
}
