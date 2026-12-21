import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, Link, RouterProvider } from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../src/queryClient.ts';
import { fromDirectoryState, isFromDirectory, STORE_ROUTE_PATH } from '../src/navigation.ts';
import { createAppRouter, type AppRouter } from '../src/router.tsx';
import { renderWithRouter } from './renderWithRouter.tsx';

// The routes render the directory and the store page, which read the API through TanStack Query. The requests
// never answer, since these tests are about the router alone.
vi.mock('../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn(() => new Promise(() => {})) }));
vi.mock('../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(() => new Promise(() => {})),
}));

const BUSINESS_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';

async function routerAt(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  await router.load();
  return router;
}

function renderAppRouter(router: AppRouter) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

// add-store-page design D-2: without this option the router wraps the app in its own error screen, in English
// and with a button that shows the error message.
describe('createAppRouter', () => {
  it('disables the router global error screen', () => {
    expect(createAppRouter(createMemoryHistory()).options.disableGlobalCatchBoundary).toBe(true);
  });
});

function storeMatch(router: Awaited<ReturnType<typeof routerAt>>) {
  return router.state.matches.find((match) => match.routeId === STORE_ROUTE_PATH);
}

// directory spec, "Store page address"; add-store-page design D-2.
describe('route tree', () => {
  it.each([`/store/${BUSINESS_ID}`, '/store/abc', '/store/La_Esquina'])('matches the store route for %s, with its address', async (path) => {
    const router = await routerAt(path);

    expect(storeMatch(router)?.params).toEqual({ address: path.slice('/store/'.length) });
  });

  it.each(['/', '/store', '/store/', '/otra', `/negocios/${BUSINESS_ID}`, '/businesses/x'])(
    'does not match the store route for %s, so the directory is shown',
    async (path) => {
      const router = await routerAt(path);

      expect(storeMatch(router)).toBeUndefined();
    },
  );

  it.each(['/otra', '/store'])('shows no not-found text of its own for %s', async (path) => {
    const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));

    renderAppRouter(router);

    await waitFor(() => expect(router.state.status).toBe('idle'));
    expect(screen.queryByText(/not found/i)).not.toBeInTheDocument();
  });
});

// business-editing spec, "Admin mode"; edit-hours-on-store-page design D-3: the address keeps a bare `?admin`.
describe('search', () => {
  it.each([
    [{ admin: '' }, '?admin'],
    [{}, ''],
    [{ admin: '', q: 'a=' }, '?admin&q=a%3D'],
  ])('writes the search %j as "%s"', async (search, address) => {
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/'] }));
    renderAppRouter(router);
    await waitFor(() => expect(router.state.status).toBe('idle'));

    await act(() => router.navigate({ to: STORE_ROUTE_PATH, params: { address: BUSINESS_ID }, search }));

    expect(router.history.location.href).toBe(`/store/${BUSINESS_ID}${address}`);
  });

  it.each(['/?admin', `/store/${BUSINESS_ID}?admin`])('leaves the address %s as it is on load', async (path) => {
    const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));

    renderAppRouter(router);

    await waitFor(() => expect(router.state.status).toBe('idle'));
    expect(router.history.location.href).toBe(path);
    expect(router.state.location.searchStr).toBe('?admin');
  });
});

// add-store-page design D-3: a store page opened from a tile carries a flag in its history entry.
describe('history state', () => {
  it('keeps the fromDirectory flag of a navigation, and going back returns to /', async () => {
    // The router listens to the history only while a RouterProvider is mounted.
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/'] }));
    renderAppRouter(router);
    await waitFor(() => expect(router.state.status).toBe('idle'));

    await act(() =>
      router.navigate({ to: STORE_ROUTE_PATH, params: { address: BUSINESS_ID }, state: fromDirectoryState() }),
    );

    expect(router.state.location.pathname).toBe(`/store/${BUSINESS_ID}`);
    expect(isFromDirectory(router.state.location.state)).toBe(true);

    await act(async () => {
      router.history.back();
    });

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('reads no flag from a store page opened directly', async () => {
    const router = await routerAt(`/store/${BUSINESS_ID}`);

    expect(isFromDirectory(router.state.location.state)).toBe(false);
  });

  it.each([undefined, null, 'x', {}, { fromDirectory: 'true' }])('reads no flag from the state %j', (state) => {
    expect(isFromDirectory(state)).toBe(false);
  });
});

// add-store-page design D-5: the directory restores its own scroll, so the router must never scroll the window.
describe('scroll', () => {
  const scrollTo = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('scrollTo', scrollTo);
  });

  afterEach(() => {
    scrollTo.mockReset();
    vi.unstubAllGlobals();
  });

  // Between two paths that both show the directory: the store page and the directory scroll the window
  // themselves on purpose (task 5.1), and this test is about the router alone.
  it('does not scroll the window on a navigation or on going back', async () => {
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/'] }));
    renderAppRouter(router);
    await waitFor(() => expect(router.state.status).toBe('idle'));

    await act(async () => {
      router.history.push('/otra');
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/otra'));
    await act(async () => {
      router.history.back();
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));

    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe('renderWithRouter', () => {
  it('renders a component that uses a router link, at the given path', async () => {
    const { router } = renderWithRouter(
      <Link to={STORE_ROUTE_PATH} params={{ address: BUSINESS_ID }}>
        Ir a la tienda
      </Link>,
      { path: '/otra' },
    );

    expect(await screen.findByRole('link', { name: 'Ir a la tienda' })).toHaveAttribute('href', `/store/${BUSINESS_ID}`);
    expect(router.state.location.pathname).toBe('/otra');
  });
});
