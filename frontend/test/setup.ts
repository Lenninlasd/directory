import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Testing Library only cleans up automatically when Vitest globals are enabled.
afterEach(() => {
  cleanup();
});

// jsdom has HTMLDialogElement but no showModal() or close() (spec 003 plan R-1).
// These stand-ins only track `open` and fire `close`. Native behavior (Escape, focus trap,
// backdrop) is not simulated and is covered by manual checks. Each one is defined only when
// jsdom does not provide it.
if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
}

if (typeof HTMLDialogElement.prototype.close !== 'function') {
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) {
      return;
    }
    this.open = false;
    // Like the native event: it does not bubble and cannot be cancelled.
    this.dispatchEvent(new Event('close'));
  };
}

// jsdom has no layout, so it has no matchMedia(), scrollIntoView(), or element scrollTo() (add-store-page design
// D-10). These stand-ins do nothing and report no media match, so no test asks for reduced motion unless it stubs
// `matchMedia` itself. Tests spy on the scroll methods to check what the page asks for.
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = function matchMedia(query: string): MediaQueryList {
    return {
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  };
}

if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = function scrollIntoView() {};
}

if (typeof Element.prototype.scrollTo !== 'function') {
  Element.prototype.scrollTo = function scrollTo() {};
}

// jsdom's window.scrollTo() exists but only reports "Not implemented" on the console. The directory and the store
// page scroll the window themselves (design D-5), so it is replaced with one that does nothing. Tests spy on it.
window.scrollTo = function scrollTo() {};
