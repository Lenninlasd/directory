import { stringifySearchWith, type HistoryState } from '@tanstack/react-router';

// The route path, the way an address is written, and the history state that the directory and the store page share. They live apart from
// `router.tsx`, which imports both screens, so neither screen imports the router module back.

/**
 * The path of the store page, in the router's syntax (directory spec, "Store page address"). The address is the
 * business id or its store name (add-store-slugs design D-5).
 */
export const STORE_ROUTE_PATH = '/store/$address';

const stringifySearchValues = stringifySearchWith(JSON.stringify, JSON.parse);

/**
 * Writes the query string of an address as the router does by default, but with no `=` after a parameter with an empty
 * value, so admin mode stays `?admin` (edit-hours-on-store-page design D-3). An `=` inside a value is written `%3D`.
 */
export function stringifySearch(search: Record<string, unknown>): string {
  return stringifySearchValues(search).replace(/=(?=&|$)/g, '');
}

// add-store-page design D-3: a store page opened from a tile carries this flag in its history entry, so
// "Volver al directorio" can go back instead of adding an entry. `HistoryState` is meant to be extended
// through `@tanstack/history`, which pnpm does not expose to this package, so the flag is written and
// read only through these two functions.
interface FromDirectoryState {
  fromDirectory: true;
}

/** The history state of a navigation from a directory tile. */
export function fromDirectoryState(): HistoryState {
  const state: FromDirectoryState = { fromDirectory: true };
  // `HistoryState` is an empty interface, so TypeScript refuses a plain assignment of a type that shares no
  // property with it. The router stores any object as the state, which `isFromDirectory` reads back.
  return state as HistoryState;
}

/** Whether a history state comes from a directory tile. */
export function isFromDirectory(state: unknown): boolean {
  return typeof state === 'object' && state !== null && (state as Partial<FromDirectoryState>).fromDirectory === true;
}

/** The button and the modifier keys of a click, as React and the DOM both give them. */
interface ClickKeys {
  button: number;
  metaKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
}

/**
 * Whether a router link follows a click in the app: the main button with no modifier key, the check of the router's
 * own `Link`. Any other click is left to the browser, which opens a new tab or window (add-store-page design D-6).
 */
export function isPlainClick(event: ClickKeys): boolean {
  return event.button === 0 && !event.metaKey && !event.altKey && !event.ctrlKey && !event.shiftKey;
}
