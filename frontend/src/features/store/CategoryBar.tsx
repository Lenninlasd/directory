import { useEffect, useRef } from 'react';
import { strings } from '../../strings.ts';
import type { CatalogSection } from './catalogView.ts';
import { scrollBehavior } from './motion.ts';
import { eyebrowClassName } from './StoreHeader.tsx';

/** A row of tabs on phones, or a list in the left column from `md` (design D-14). */
export type CategoryBarLayout = 'tabs' | 'list';

interface CategoryBarProps {
  layout: CategoryBarLayout;
  sections: readonly CatalogSection[];
  /** The ids of the section headings, in the order of `sections`. */
  sectionIds: readonly string[];
  /** The section being read, from `useActiveSection`. */
  activeIndex: number;
  /** "Hoy · …" under "Menú" in the list, or `null` for a business without hours. */
  todayHours: string | null;
}

/** The px left of the marked tab when the row scrolls to it, so the tab before it still shows. */
const TAB_LEAD = 20;

// directory spec, "Store page category bar": one item per section, which scrolls to it, and the marked item of the
// section being read. StorePage renders both layouts, and CSS shows one. A catalog of one section has no bar.
export function CategoryBar({ layout, sections, sectionIds, activeIndex, todayHours }: CategoryBarProps) {
  const tabRowRef = useRef<HTMLUListElement>(null);

  // design D-10: the row scrolls itself. scrollIntoView on the tab would stop the page's smooth scroll.
  useEffect(() => {
    const row = tabRowRef.current;
    const tab = row?.children[activeIndex];
    if (row !== null && row !== undefined && tab instanceof HTMLElement) {
      row.scrollTo({ left: tab.offsetLeft - TAB_LEAD, behavior: scrollBehavior() });
    }
  }, [activeIndex]);

  if (sections.length < 2) {
    return null;
  }

  // Under the top bar and, on phones, the row of tabs: each heading has the scroll margin of what sticks above it.
  const goToSection = (index: number) => {
    const id = sectionIds[index];
    if (id !== undefined) {
      document.getElementById(id)?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    }
  };

  if (layout === 'tabs') {
    return (
      <nav
        aria-label={strings.categoryBarLabel}
        className="sticky top-14 z-10 -mx-5 border-y border-hairline bg-cream/90 backdrop-blur-md md:hidden"
      >
        <ul ref={tabRowRef} className="flex gap-6 overflow-x-auto px-5 [scrollbar-width:none]">
          {sections.map((section, index) => {
            const isActive = index === activeIndex;
            return (
              <li key={section.name} className="shrink-0">
                <button
                  type="button"
                  onClick={() => goToSection(index)}
                  aria-current={isActive ? 'true' : undefined}
                  className={`relative min-h-12 text-sm whitespace-nowrap transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:bg-terracotta motion-safe:after:transition-transform motion-safe:after:duration-300 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-espresso ${
                    isActive ? 'font-semibold text-espresso after:scale-x-100' : 'text-roast after:scale-x-0'
                  }`}
                >
                  {section.name}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    // Sticky inside the left column, which is as tall as the row, so the summary above it scrolls away (design D-14).
    <nav aria-label={strings.categoryBarLabel} className="sticky top-[4.5rem] mt-8 border-t border-hairline pt-6">
      <p className={`${eyebrowClassName} text-roast`}>{strings.menuHeading}</p>
      {todayHours !== null && <p className="mt-1 text-sm text-roast">{todayHours}</p>}
      <ul className="mt-4 max-h-[calc(100dvh-14rem)] overflow-y-auto border-l border-hairline">
        {sections.map((section, index) => {
          const isActive = index === activeIndex;
          return (
            <li key={section.name}>
              <button
                type="button"
                onClick={() => goToSection(index)}
                aria-current={isActive ? 'true' : undefined}
                className={`-ml-px flex min-h-11 w-full items-baseline gap-3 border-l-2 py-2 pl-4 text-left text-[0.95rem] break-words transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-espresso ${
                  isActive ? 'border-terracotta font-medium text-espresso' : 'border-transparent text-roast hover:text-espresso'
                }`}
              >
                <span aria-hidden="true" className={`font-display text-xs tabular-nums ${isActive ? 'text-terracotta' : ''}`}>
                  {section.number}
                </span>
                <span className="min-w-0">{section.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
