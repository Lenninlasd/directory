import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses } from '../src/api/businesses.ts';
import { fetchCatalog } from '../src/api/catalog.ts';
import { App } from '../src/App.tsx';
import { createQueryClient } from '../src/queryClient.ts';
import { createAppRouter } from '../src/router.tsx';
import { BUSINESS_ID, storeBusiness, storeCatalog } from './features/store/storeFixtures.tsx';

vi.mock('../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
vi.mock('../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(),
}));

afterEach(() => {
  vi.mocked(fetchBusinesses).mockReset();
  vi.mocked(fetchCatalog).mockReset();
});

/** The app at `path`, with a memory history, so no test touches the real address bar (design D-2). */
function renderApp(path = '/') {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={createQueryClient()}>
      <App router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const directoryHeading = { level: 1, name: 'Negocios en Alameda del Río' } as const;

describe('App', () => {
  it('renders the business list inside the main landmark', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([]);

    renderApp();

    expect(await screen.findByText('Aún no hay negocios disponibles')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it('shows the directory title as the page main heading (spec 003 AC-1.4)', async () => {
    vi.mocked(fetchBusinesses).mockReturnValue(new Promise(() => {}));

    renderApp();

    expect(await screen.findByRole('heading', directoryHeading)).toBeInTheDocument();
  });

  // directory spec, "Store page address", scenario "Any other path".
  it.each(['/otra', '/store', '/store/'])('shows the directory at %s', async (path) => {
    vi.mocked(fetchBusinesses).mockResolvedValue([]);

    renderApp(path);

    expect(await screen.findByRole('heading', directoryHeading)).toBeInTheDocument();
    expect(await screen.findByText('Aún no hay negocios disponibles')).toBeInTheDocument();
    expect(fetchCatalog).not.toHaveBeenCalled();
  });

  // directory spec, "Store page address", scenario "Opening the address directly"; design D-4.
  it('shows the store page at /store/{id}, with the directory hidden but kept', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([storeBusiness()]);
    vi.mocked(fetchCatalog).mockResolvedValue(storeCatalog);

    renderApp(`/store/${BUSINESS_ID}`);

    expect(await screen.findByRole('heading', { level: 1, name: 'Panadería La Esquina' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', directoryHeading)).not.toBeInTheDocument();
    // Hidden from the screen and the accessibility tree, but still mounted with its state.
    expect(screen.getByRole('heading', { ...directoryHeading, hidden: true }).closest('[hidden]')).not.toBeNull();
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });
});
