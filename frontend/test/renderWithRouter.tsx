import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { STORE_ROUTE_PATH } from '../src/router.tsx';

/**
 * Renders a component that uses router links or hooks (add-store-page design, risk "Tests need a router").
 * The routes have the app's paths, the component is the root's content, and a memory history keeps the
 * test away from the real address bar.
 */
export function renderWithRouter(ui: ReactNode, { path = '/' }: { path?: string } = {}) {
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
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    scrollRestoration: () => false,
  });
  return { router, ...render(<RouterProvider router={router} />) };
}
