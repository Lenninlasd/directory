/** Whether the system asks for reduced motion. */
export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * How the page scrolls: smoothly, or at once while the system asks for reduced motion (directory spec, "Store page
 * accessibility", scenario "Reduced motion"; add-store-page design D-10).
 */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'instant' : 'smooth';
}
