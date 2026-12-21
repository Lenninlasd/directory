import { Link, useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CatalogNotFoundError, type CatalogProduct } from '../../api/catalog.ts';
import { DIRECTORY_TIME_ZONE } from '../../clock.ts';
import { isFromDirectory } from '../../navigation.ts';
import { strings } from '../../strings.ts';
import { useClock } from '../../useClock.ts';
import { AdminKeyDialog } from '../businesses/AdminKeyDialog.tsx';
import { adminSearch, useAdminMode } from '../businesses/adminMode.ts';
import { useAdminKeyRequest } from '../businesses/useAdminKeyRequest.ts';
import { useBusinesses } from '../businesses/useBusinesses.ts';
import { BusinessInfoDialog } from './BusinessInfoDialog.tsx';
import { BusinessSummary } from './BusinessSummary.tsx';
import { OrderBar } from './OrderBar.tsx';
import { OrderDrawer } from './OrderDrawer.tsx';
import { OrderPanel } from './OrderPanel.tsx';
import type { PhotoEditing } from './PhotoPicker.tsx';
import { orderTotalLine } from './price.ts';
import type { Ordering } from './ProductRowParts.tsx';
import { buildCatalogView, catalogHasPhotos } from './catalogView.ts';
import { CatalogSection } from './CatalogSection.tsx';
import { CategoryBar } from './CategoryBar.tsx';
import { StoreHeader, storeContainerClassName, StoreTopBar, type CatalogFacts } from './StoreHeader.tsx';
import { openStatus } from './openStatus.ts';
import { todayHours } from './todayHours.ts';
import { useActiveSection } from './useActiveSection.ts';
import { useOrder } from './useOrder.ts';
import { findStoreBusiness } from './storeAddress.ts';
import { isBusinessId, useCatalog } from './useCatalog.ts';

interface StorePageProps {
  /**
   * The last part of the address, as written: a business id or a store name, in any case of letters (directory spec,
   * "Store page address" and "Store page states").
   */
  address: string;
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

/** What the page shows: one of the four states of "Store page states". */
type PageState = 'notFound' | 'loading' | 'error' | 'page';

/**
 * Whether no element has keyboard focus. The browser moves focus to the body when the focused element leaves the
 * page, so after a state replaced another, this means focus was inside the one replaced, or nowhere.
 */
function isFocusOnBody(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

const NO_PRODUCTS: readonly CatalogProduct[] = [];

const buttonClassName =
  'inline-flex min-h-11 items-center rounded-full bg-espresso px-5 font-medium text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso';

// The store page of a business (directory spec, "Store page states"; add-store-page design D-7, D-13). The business
// comes from the directory's list, in the same cache, and the catalog from its own query. It always shows one of the
// page, "Cargando…", the not-found message, or the load error.
//
// add-store-slugs design D-5: at /store/{id} the catalog loads at the same time as the list. At /store/{name} the page
// waits for the list, finds the business with that name, and only then loads its catalog by id. The catalog query and
// the order memory use the business id, never the address, so the two addresses of one store share them.
export function StorePage({ address }: StorePageProps) {
  const businesses = useBusinesses();
  const isIdAddress = isBusinessId(address);
  const business = businesses.data === undefined ? null : findStoreBusiness(businesses.data, address);
  // A store name opens a page only for a business with a published catalog (business-catalog spec, "Store name command",
  // scenario "A business without a catalog"), so its catalog is not asked for otherwise.
  const businessId = isIdAddress ? address : business?.hasCatalog === true ? business.id : null;
  // A name not found yet is not a UUID, so its query is never sent.
  const catalog = useCatalog(businessId ?? address);
  const businessName = business?.name ?? null;
  const sections = useMemo(() => buildCatalogView(catalog.data?.products ?? []), [catalog.data]);
  // Once for the page: only a catalog with a photo gives its products a square (add-product-photos design D-15).
  const hasPhotos = useMemo(() => catalogHasPhotos(catalog.data?.products ?? NO_PRODUCTS), [catalog.data]);
  const anchorPrefix = useId();
  const sectionIds = useMemo(
    () => sections.map((_section, index) => `${anchorPrefix}-section-${index}`),
    [sections, anchorPrefix],
  );
  const activeSectionIndex = useActiveSection(sectionIds);
  const order = useOrder(businessId, catalog.data?.products ?? NO_PRODUCTS);
  // One clock for the page, in the directory's time zone: the status and the hours of today follow it within one
  // minute (directory spec, "Store open status"; add-store-open-status design D-7).
  const clock = useClock(DIRECTORY_TIME_ZONE);
  // Admin mode changes only the information dialog and the squares of the products, and the links to the directory
  // keep it (business-editing spec, "Admin mode").
  const adminMode = useAdminMode();
  // One key dialog for the page, shared by the information dialog and the photo control (add-product-photos D-27).
  const keyRequest = useAdminKeyRequest();
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  // The summary is rendered twice, so the button that opened the dialog is kept to give focus back to it.
  const infoOpenerRef = useRef<HTMLButtonElement | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const orderBarButtonRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  // Read once: whether the page was opened from a directory tile, whose history entry has the flag (design D-3).
  const [isFromTile] = useState(() => isFromDirectory(router.state.location.state));
  // The main text of the state shown: the business name, "Cargando…", the not-found message, or the load error. A
  // callback ref, since they are different elements (design D-5).
  const mainTextRef = useRef<HTMLElement | null>(null);
  const setMainText = useCallback((element: HTMLElement | null) => {
    mainTextRef.current = element;
  }, []);
  // The state focus was last handled for, so a render of the same state never moves focus.
  const shownStateRef = useRef<PageState | null>(null);

  // directory spec, "Store page address", scenario "Opening from a tile"; design D-5. The page opens from its top:
  // the router does not scroll the window (router.tsx).
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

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

  // directory spec, "Store page states", scenario "Not found": no business has the id or the name, or the catalog route
  // answers 404.
  const isNotFound =
    catalog.error instanceof CatalogNotFoundError ||
    (businesses.data !== undefined && (business === null || (!isIdAddress && !business.hasCatalog)));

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

  // directory spec, "Store page order panel", scenario "Closing the side panel": focus goes to "Ver pedido", or to the
  // business name once the order became empty, since the bar is gone.
  const closeDrawer = () => {
    setIsDrawerOpen(false);
    (order.summary.count > 0 ? orderBarButtonRef.current : mainTextRef.current)?.focus();
  };

  // "Reintentar" loads both again (scenario "Load error"). A query with data refetches in the background.
  const retry = () => {
    void businesses.refetch();
    void catalog.refetch();
  };

  // tabIndex -1 on the main text of each state, which can then take focus (design D-5).
  let pageState: PageState;
  let content;
  if (isNotFound) {
    // Shown at once: a 404 is never retried, and a name is looked up in the list, with no request of its own (design D-7).
    pageState = 'notFound';
    content = (
      <div className="flex flex-col items-start gap-4 py-10">
        <h1 ref={setMainText} tabIndex={-1} className="font-display text-3xl font-normal tracking-tight focus:outline-none">
          {strings.storeNotFound}
        </h1>
        <Link to="/" search={adminSearch(adminMode)} className={buttonClassName}>
          {strings.viewAllBusinesses}
        </Link>
      </div>
    );
  } else if (isLoading(businesses) || isLoading(catalog)) {
    pageState = 'loading';
    content = (
      <p ref={setMainText} role="status" tabIndex={-1} className="py-10 text-roast focus:outline-none">
        {strings.loading}
      </p>
    );
  } else if (business === null || catalog.data === undefined) {
    // Shows only the friendly message, never the error details, as the directory does (spec 001 AC-6.4).
    pageState = 'error';
    content = (
      <div role="alert" className="flex flex-col items-start gap-3 py-10">
        <p ref={setMainText} tabIndex={-1} className="text-terracotta focus:outline-none">
          {strings.catalogLoadError}
        </p>
        <button type="button" onClick={retry} className={buttonClassName}>
          {strings.retry}
        </button>
      </div>
    );
  } else {
    pageState = 'page';
    const { currency, products } = catalog.data;
    const facts: CatalogFacts | null =
      currency !== null && products.length > 0
        ? { productCount: products.length, sectionCount: sections.length, currency }
        : null;
    const status = openStatus(business.openingHours, business.closedOn, clock);
    const today = todayHours(business.openingHours, business.closedOn, clock);
    // add-store-open-status design D-8: while closed, nothing is added and the order is not sent. A business with
    // no status orders as before.
    const canOrder = status.kind === 'open' || status.kind === 'none';
    const { whatsappNumber } = business;
    const orderPanelProps =
      whatsappNumber === null || facts === null
        ? null
        : {
            businessName: business.name,
            whatsappNumber,
            currency: facts.currency,
            lines: order.lines,
            summary: order.summary,
            onAdd: order.add,
            onRemove: order.remove,
            onRemoveLine: order.removeLine,
            onClear: order.clear,
            canOrder,
          };
    // design D-22: only changes are announced; an order that becomes empty says so.
    let orderAnnouncement = '';
    if (orderPanelProps !== null && order.hasChanged) {
      orderAnnouncement =
        order.summary.count > 0
          ? strings.orderAnnouncement(order.summary.count, orderTotalLine(order.summary, orderPanelProps.currency))
          : strings.emptyOrderTitle;
    }
    // Orders reach the business only through WhatsApp: without a valid number there are no controls, no panel, and
    // no bar (directory spec, "Store page quantities", scenario "No WhatsApp number"). The product dialog repeats the
    // announcement (add-product-photos design D-17).
    const ordering: Ordering | null =
      whatsappNumber === null
        ? null
        : {
            order: order.order,
            onAdd: order.add,
            onRemove: order.remove,
            canAdd: canOrder,
            announcement: orderAnnouncement,
          };
    // Photos are added only where the site accepts them: `deploy.sh` turns them on for `dev` alone, since the photos of
    // `prod` come with the promotion (add-product-photos design D-24). Admin mode always shows the squares there.
    const photoEditing: PhotoEditing | null =
      adminMode && import.meta.env.VITE_PHOTO_UPLOADS === 'on'
        ? { businessId: business.id, requestAdminKey: keyRequest.requestAdminKey }
        : null;
    const showsPhotos = hasPhotos || photoEditing !== null;
    const categoryBarProps = { sections, sectionIds, activeIndex: activeSectionIndex, todayHours: today };
    // design D-14: rendered twice, in the left column from `md` and under the header on phones. CSS shows one.
    const summary = <BusinessSummary business={business} openStatus={status} todayHours={today} onOpenInfo={openInfo} />;

    content = (
      <>
        <StoreHeader
          businessName={business.name}
          hasWhatsapp={whatsappNumber !== null}
          facts={facts}
          headingRef={setMainText}
        />
        <div
          className={`md:grid md:grid-cols-[16rem_minmax(0,1fr)] md:gap-10 ${
            orderPanelProps === null ? '' : 'xl:grid-cols-[16rem_minmax(0,1fr)_21rem] xl:gap-12'
          }`}
        >
          {/* Keeps the grid's stretch, so it is as tall as the row and the category bar can stick inside it (D-14). */}
          <aside className="hidden md:block">
            {summary}
            {facts !== null && <CategoryBar layout="list" {...categoryBarProps} />}
          </aside>
          <div className="min-w-0">
            <div className="pb-10 md:hidden">{summary}</div>
            {facts === null ? (
              <p className="text-roast">{strings.noCatalog}</p>
            ) : (
              <>
                <CategoryBar layout="tabs" {...categoryBarProps} />
                {sections.map((section, index) => (
                  <CatalogSection
                    key={section.name}
                    section={section}
                    anchorId={sectionIds[index] ?? ''}
                    currency={facts.currency}
                    ordering={ordering}
                    showsPhotos={showsPhotos}
                    photoEditing={photoEditing}
                  />
                ))}
              </>
            )}
          </div>
          {/* design D-15: from `xl`, the third column, which stays in view and scrolls its lines inside. */}
          {orderPanelProps !== null && (
            <section
              aria-label={strings.orderTitle}
              className="sticky top-[4.5rem] hidden max-h-[calc(100dvh-9rem)] self-start overflow-hidden rounded-2xl border border-hairline bg-paper shadow-xl xl:flex xl:flex-col"
            >
              <OrderPanel {...orderPanelProps} />
            </section>
          )}
        </div>
        <BusinessInfoDialog
          business={business}
          todayHours={today}
          today={clock.date}
          adminMode={adminMode}
          requestAdminKey={keyRequest.requestAdminKey}
          open={isInfoOpen}
          onClose={closeInfo}
        />
        {/* A native modal dialog: opened last, it is shown over the dialog that asked for the key. */}
        {adminMode && <AdminKeyDialog {...keyRequest.keyDialogProps} />}
        {orderPanelProps !== null && (
          <>
            {/* Below `xl`: the bar at the bottom while the order has units, and the side panel it opens. */}
            {order.summary.count > 0 && (
              <OrderBar
                summary={order.summary}
                currency={orderPanelProps.currency}
                onOpen={() => setIsDrawerOpen(true)}
                buttonRef={orderBarButtonRef}
              />
            )}
            <OrderDrawer open={isDrawerOpen} onClose={closeDrawer}>
              <OrderPanel {...orderPanelProps} onClose={() => setIsDrawerOpen(false)} />
            </OrderDrawer>
            {/* One status for the whole page: the panel is rendered twice, so two would speak (design D-22). */}
            <p role="status" className="sr-only">
              {orderAnnouncement}
            </p>
          </>
        )}
      </>
    );
  }

  // directory spec, "Store page address", scenarios "Focus on arrival" and "Focus when the state changes"; design D-5.
  // On arrival, focus moves only when the page opens from a tile. Later, it moves only when it was inside the state
  // that was replaced, so a person who already moved on keeps their place.
  useLayoutEffect(() => {
    const previousState = shownStateRef.current;
    shownStateRef.current = pageState;
    if (previousState === pageState) {
      return;
    }
    if (previousState === null ? isFromTile : isFocusOnBody()) {
      mainTextRef.current?.focus();
    }
  }, [pageState, isFromTile]);

  return (
    // The bottom padding leaves room for the bar at the bottom below `xl`.
    <div className="min-h-screen bg-cream pb-32 font-text text-espresso xl:pb-20">
      <StoreTopBar adminMode={adminMode} />
      <main className={storeContainerClassName}>{content}</main>
    </div>
  );
}
