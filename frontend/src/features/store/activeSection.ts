/**
 * The index of the section being read: the last one whose heading is at or above `threshold`, measured
 * like `getBoundingClientRect().top`, or 0 when none is (directory spec, "Store page category bar",
 * scenario "Reading"; add-store-page design D-10).
 */
export function activeSection(headingTops: readonly number[], threshold: number): number {
  let active = 0;
  headingTops.forEach((top, index) => {
    if (top <= threshold) {
      active = index;
    }
  });
  return active;
}
