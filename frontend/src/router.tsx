import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useRouterState,
  type RouterHistory,
} from '@tanstack/react-router';
import { Directory } from './features/businesses/Directory.tsx';
import { StorePage } from './features/store/StorePage.tsx';
import { STORE_ROUTE_PATH, stringifySearch } from './navigation.ts';

// add-store-page design D-4: the directory is always rendered, and hidden while the store page is shown, so its
// search text, category, and featured row are kept for the way back. It restores its scroll and focus when it is
// shown again (design D-5).
function RootLayout() {
  const isStorePage = useRouterState({
    select: (state) => state.matches.some((match) => match.routeId === STORE_ROUTE_PATH),
  });
  return (
    <>
      <Directory isHidden={isStorePage} />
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
    stringifySearch,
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
