import { useEffect, useState } from 'react';
import { activeSection } from './activeSection.ts';

/** The px a heading may sit below its scroll margin and still count as reached, for rounding after a scroll. */
const TOLERANCE = 2;

/**
 * The index of the section being read, followed with a passive `scroll` listener (directory spec, "Store page category
 * bar", scenario "Reading"; add-store-page design D-10). `anchorIds` are the elements of the section headings. The
 * line is their `scroll-margin-top`, which is the height of what sticks above them on this screen width.
 */
export function useActiveSection(anchorIds: readonly string[]): number {
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (anchorIds.length < 2) {
      return;
    }
    const update = () => {
      const anchors = anchorIds.map((id) => document.getElementById(id));
      const first = anchors[0];
      const scrollMargin = first ? parseFloat(getComputedStyle(first).scrollMarginTop) || 0 : 0;
      const tops = anchors.map((anchor) => anchor?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY);
      setActive(activeSection(tops, scrollMargin + TOLERANCE));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [anchorIds]);

  return active;
}
