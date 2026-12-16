import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  type HistoryState,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { STORE_ROUTE_PATH, stringifySearch } from '../src/navigation.ts';

/**
 * Renders a component that uses router links or hooks (add-store-page design, risk "Tests need a router").
 * The routes have the app's paths, the component is the root's content, and a memory history keeps the
 * test away from the real address bar. Addresses are written as the app's router does. `state` is the history state of that first entry, as a navigation
 * from a directory tile leaves it (design D-3).
 */
export function renderWithRouter(
  ui: ReactNode,
  { path = '/', state }: { path?: string; state?: HistoryState } = {},
) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        {ui}
        <Outlet />
      </>
    ),
    notFoundComponent: () => null,
  });
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: '/' }),
    createRoute({ getParentRoute: () => rootRoute, path: STORE_ROUTE_PATH }),
  ]);
  const history = createMemoryHistory({ initialEntries: [path] });
  if (state !== undefined) {
    history.replace(path, state);
  }
  const router = createRouter({
    routeTree,
    history,
    stringifySearch,
    scrollRestoration: () => false,
  });
  return { router, ...render(<RouterProvider router={router} />) };
}
