import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AssistantCardData } from '../../api/assistant.ts';
import type { Business } from '../../api/businesses.ts';
import { DIRECTORY_TIME_ZONE } from '../../clock.ts';
import { strings } from '../../strings.ts';
import { useClock } from '../../useClock.ts';
import { isLongEnough } from '../assistant/assistantKey.ts';
import { AssistantSection } from '../assistant/AssistantSection.tsx';
import { useAssistant } from '../assistant/useAssistant.ts';
import { isAdminMode } from './adminMode.ts';
import { BusinessDetailDialog } from './BusinessDetailDialog.tsx';
import { BusinessResults } from './BusinessResults.tsx';
import { CategoryFilter } from './CategoryFilter.tsx';
import { DirectoryHeader } from './DirectoryHeader.tsx';
import {
  addCited,
  categoryKeysOf,
  featuredBusinesses,
  filterBusinesses,
  listCategoryOptions,
  opensStorePage,
  resolveSelectedCategory,
} from './directory.ts';
import { FeaturedSection } from './FeaturedSection.tsx';
import { SearchInput } from './SearchInput.tsx';
import { useBusinesses } from './useBusinesses.ts';

const NO_BUSINESSES: readonly Business[] = [];
const NO_CARDS: readonly AssistantCardData[] = [];

interface DirectoryProps {
  /**
   * True while a store page is shown: the directory stays mounted with its state, hidden (add-store-page design D-4).
   * Shown unless the router says so.
   */
  isHidden?: boolean;
}

/** Where the directory was when a tile opened a store page, for the way back (add-store-page design D-5). */
interface StoreOpener {
  scrollY: number;
  /** The tile's link itself: a business can have two tiles, one in the featured row and one in the full list. */
  link: HTMLElement;
}

// The directory screen (spec 003 plan section 1). UI state holds only the search text, the selected
// category key, and the open business id; business data stays in the query cache (plan D-2).
export function Directory({ isHidden = false }: DirectoryProps) {
  const { data, isPending, isError, refetch } = useBusinesses();
  const [searchText, setSearchText] = useState('');
  const assistant = useAssistant(searchText);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string | null>(null);
  const [openBusinessId, setOpenBusinessId] = useState<string | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const storeOpenerRef = useRef<StoreOpener | null>(null);
  const wasHiddenRef = useRef(isHidden);
  // Read once: admin mode lasts as long as the page (business-editing spec, "Admin mode"; design D-13).
  const [adminMode] = useState(() => isAdminMode(window.location.search));
  // One clock for every tile, in the directory's time zone: one interval, not one per tile (add-store-open-status
  // design D-7).
  const clock = useClock(DIRECTORY_TIME_ZONE);

  const businesses = data ?? NO_BUSINESSES;
  const categoryOptions = useMemo(() => listCategoryOptions(businesses), [businesses]);
  // Derived at render time, so a reload that drops the category selects "Todos" (AC-3.10, plan D-3).
  const categoryKey = resolveSelectedCategory(categoryOptions, selectedCategoryKey);
  // The assistant's answer, and so what it adds to the results, lasts as long as the text it answers (design D-36).
  const cards = assistant.run?.final?.cards ?? NO_CARDS;
  const allResults = useMemo(
    () => addCited(filterBusinesses(businesses, { searchText, categoryKey: null }), businesses, cards),
    [businesses, searchText, cards],
  );
  const results = useMemo(
    () => filterBusinesses(allResults, { searchText: '', categoryKey }),
    [allResults, categoryKey],
  );
  const enabledCategoryKeys = useMemo(() => categoryKeysOf(allResults), [allResults]);
  const citedProducts = useMemo(() => new Map(cards.map(({ id, product }) => [id, product])), [cards]);
  const featured = useMemo(
    () => featuredBusinesses(businesses, { searchText, categoryKey }),
    [businesses, searchText, categoryKey],
  );
  const categoryLabel = categoryOptions.find((option) => option.key === categoryKey)?.label ?? null;
  const isAssistantShown = isLongEnough(searchText);
  const hasBusinesses = !isPending && !isError && businesses.length > 0;

  // Read from the query data, so a reload that removes the business closes the dialog (AC-8.7).
  const openBusiness = businesses.find((business) => business.id === openBusinessId) ?? null;
  const isDialogOpen = openBusiness !== null;

  // The page behind the dialog does not scroll (AC-8.8); index.css keeps the scrollbar gutter (R-5).
  useEffect(() => {
    if (!isDialogOpen) {
      return;
    }
    document.documentElement.classList.add('overflow-hidden');
    return () => document.documentElement.classList.remove('overflow-hidden');
  }, [isDialogOpen]);

  // directory spec, "Leaving the store page"; add-store-page design D-5. When a store page closes, the directory goes
  // back to where it was before the browser paints: neither the router nor the browser restores the scroll (router.tsx,
  // main.tsx). After a store page opened directly, it starts from its top.
  useLayoutEffect(() => {
    const wasHidden = wasHiddenRef.current;
    wasHiddenRef.current = isHidden;
    if (isHidden || !wasHidden) {
      return;
    }
    const opener = storeOpenerRef.current;
    window.scrollTo({ top: opener?.scrollY ?? 0, behavior: 'instant' });
    opener?.link.focus({ preventScroll: true });
  }, [isHidden]);

  const handleSearchChange = (text: string) => {
    setSearchText(text);
    // A search starts over every category, so an answer never disables the selected one (design D-36).
    setSelectedCategoryKey(null);
    assistant.onTextChange(text);
  };

  const handleOpen = (business: Business, trigger: HTMLElement) => {
    if (opensStorePage(business, adminMode)) {
      // The tile's link navigates by itself; this keeps what the way back restores. It is kept after the way back, so
      // going forward and back again restores the same place (scenario "Going forward").
      storeOpenerRef.current = { scrollY: window.scrollY, link: trigger };
      return;
    }
    openerRef.current = trigger;
    setOpenBusinessId(business.id);
  };

  // Focus goes back to the tile explicitly, since Safari does not focus a button on click (plan D-5).
  const handleDialogClose = () => {
    setOpenBusinessId(null);
    openerRef.current?.focus();
    openerRef.current = null;
  };

  // `hidden` also takes the directory out of the accessibility tree and the tab order (design D-4).
  return (
    <div hidden={isHidden}>
      <DirectoryHeader
        search={
          hasBusinesses ? (
            <SearchInput value={searchText} onChange={handleSearchChange} onEnter={assistant.onEnter} />
          ) : null
        }
      />
      <main className="mx-auto max-w-5xl pb-10">
        {isPending ? (
          <div className="p-4">
            <p role="status" className="text-ink-muted">
              {strings.loading}
            </p>
          </div>
        ) : isError ? (
          // Shows only the friendly message, never the error details (spec 001 AC-6.4).
          <div className="p-4">
            <div role="alert" className="flex flex-col items-start gap-3">
              <p className="text-danger">{strings.loadError}</p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="min-h-11 rounded-md bg-brand px-4 font-semibold text-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {strings.retry}
              </button>
            </div>
          </div>
        ) : businesses.length === 0 ? (
          <div className="p-4">
            <p className="text-ink-muted">{strings.empty}</p>
          </div>
        ) : (
          <>
            <CategoryFilter
              options={categoryOptions}
              selectedKey={categoryKey}
              enabledKeys={enabledCategoryKeys}
              onSelect={setSelectedCategoryKey}
            />
            {results.length > 0 && (
              <FeaturedSection businesses={featured} adminMode={adminMode} clock={clock} onOpen={handleOpen} />
            )}
            {isAssistantShown && <AssistantSection run={assistant.run} isError={assistant.isError} />}
            <BusinessResults
              businesses={results}
              categoryLabel={categoryLabel}
              searchText={searchText}
              isAssistantShown={isAssistantShown}
              citedProducts={citedProducts}
              adminMode={adminMode}
              clock={clock}
              onOpen={handleOpen}
            />
          </>
        )}
      </main>
      <BusinessDetailDialog business={openBusiness} onClose={handleDialogClose} adminMode={adminMode} clock={clock} />
    </div>
  );
}
