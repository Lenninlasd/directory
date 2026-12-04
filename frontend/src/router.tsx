import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useRouterState,
  type HistoryState,
  type RouterHistory,
} from '@tanstack/react-router';
import { Directory } from './features/businesses/Directory.tsx';
import { StorePage } from './features/store/StorePage.tsx';

/** The path of the store page, in the router's syntax (directory spec, "Store page address"). */
export const STORE_ROUTE_PATH = '/store/$businessId';

// add-store-page design D-4: the directory is always rendered, and hidden while the store page is shown, so its
// search text, category, and featured row are kept for the way back. `hidden` also takes it out of the
// accessibility tree and the tab order.
function RootLayout() {
  const isStorePage = useRouterState({
    select: (state) => state.matches.some((match) => match.routeId === STORE_ROUTE_PATH),
  });
  return (
    <>
      <div hidden={isStorePage}>
        <Directory />
      </div>
      <Outlet />
    </>
  );
}

// The key gives each business its own state: its order, its open dialog, and its expanded description (design D-4).
function StoreRoute() {
  const { businessId } = storeRoute.useParams();
  return <StorePage key={businessId} businessId={businessId} />;
}

// add-store-page design D-2: two routes defined in code, so the router needs no plugin or CLI.
const rootRoute = createRootRoute({
  component: RootLayout,
  // Any other path shows the directory (directory spec, "Store page address", scenario "Any other path"),
  // so an unmatched path adds nothing of its own.
  notFoundComponent: () => null,
});

// The directory itself is rendered by the root, so the index route renders nothing.
const directoryRoute = createRoute({ getParentRoute: () => rootRoute, path: '/' });

const storeRoute = createRoute({ getParentRoute: () => rootRoute, path: STORE_ROUTE_PATH, component: StoreRoute });

const routeTree = rootRoute.addChildren([directoryRoute, storeRoute]);

/** Creates the app's router. Tests pass a memory history; the app uses the browser's. */
export function createAppRouter(history: RouterHistory = createBrowserHistory()) {
  return createRouter({
    routeTree,
    history,
    // add-store-page design D-5: the directory restores its own scroll and focus on the way back. Even with
    // scroll restoration off, the router scrolls the window to the top after every navigation, the back
    // button included, which `resetScroll` cannot prevent. A function that returns false turns that off.
    scrollRestoration: () => false,
    // add-store-page design D-2: otherwise the router wraps the app in its own error screen, in English and with
    // a button that shows the error message, against "Interface text" and the rule of no technical details.
    disableGlobalCatchBoundary: true,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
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
