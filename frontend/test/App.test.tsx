import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses } from '../src/api/businesses.ts';
import { fetchCatalog } from '../src/api/catalog.ts';
import { App } from '../src/App.tsx';
import { createQueryClient } from '../src/queryClient.ts';
import { createAppRouter } from '../src/router.tsx';
import { card } from './features/assistant/assistantFixtures.ts';
import { fakeAssistant } from './features/assistant/fakeAssistant.ts';
import { BUSINESS_ID, storeBusiness, storeCatalog } from './features/store/storeFixtures.tsx';

vi.mock('../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
vi.mock('../src/api/assistant.ts', () => ({ streamAssistant: vi.fn() }));
vi.mock('../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(),
}));

afterEach(() => {
  vi.mocked(fetchBusinesses).mockReset();
  vi.mocked(fetchCatalog).mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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

// directory spec, "Leaving the store page" and "Store page address", scenario "Opening from a tile"; add-store-page
// design D-3, D-5.
describe('App: from a tile to the store page and back', () => {
  const cafe = storeBusiness({
    id: '7c1d0f35-2b8e-4e57-a1a4-5f0e3b9c6d22',
    name: 'Café del Río',
    category: 'Cafetería',
    hasCatalog: false,
    closedOn: null,
  });
  const storeHeading = { level: 1, name: 'Panadería La Esquina' } as const;
  const catalogLinkName = 'Ver catálogo de Panadería La Esquina';

  /** The tile of the store in the full list, once the directory has loaded. */
  async function catalogLinkInResults() {
    const section = await screen.findByRole('region', { name: 'Todos los negocios' });
    return within(section).getByRole('link', { name: catalogLinkName });
  }

  async function goBack(router: ReturnType<typeof renderApp>) {
    await act(async () => {
      router.history.back();
    });
    await screen.findByRole('heading', directoryHeading);
  }

  it('shows the store page from its top, and the same search, category, scroll, and tile focus after going back', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([storeBusiness(), cafe]);
    vi.mocked(fetchCatalog).mockResolvedValue(storeCatalog);
    const scrollTo = vi.spyOn(window, 'scrollTo');
    const router = renderApp();
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'Esquina' } });
    fireEvent.click(screen.getByRole('button', { name: 'Panadería' }));
    vi.stubGlobal('scrollY', 640);
    const link = screen.getByRole('link', { name: catalogLinkName });

    fireEvent.click(link);

    const heading = await screen.findByRole('heading', storeHeading);
    expect(router.state.location.pathname).toBe(`/store/${BUSINESS_ID}`);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
    expect(heading).toHaveFocus();

    await goBack(router);

    expect(screen.getByRole('searchbox')).toHaveValue('Esquina');
    expect(screen.getByRole('button', { name: 'Panadería' })).toHaveAttribute('aria-pressed', 'true');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 640, behavior: 'instant' });
    expect(link).toHaveFocus();
  });

  // directory-assistant spec, "Assistant runs", scenario "A visit to a store page".
  it('shows the search text and the answer of the assistant after going back from a card', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([storeBusiness(), cafe]);
    vi.mocked(fetchCatalog).mockResolvedValue(storeCatalog);
    const runs = fakeAssistant();
    const router = renderApp();
    const search = await screen.findByRole('searchbox');
    fireEvent.change(search, { target: { value: 'limonada fría' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    await act(async () => {});
    runs[0]?.answer('La Esquina la vende.', [card({ id: BUSINESS_ID, name: 'Panadería La Esquina', hasCatalog: true })]);
    const link = await screen.findByRole('link', { name: catalogLinkName });

    fireEvent.click(link);
    await screen.findByRole('heading', storeHeading);
    await goBack(router);

    expect(screen.getByRole('searchbox')).toHaveValue('limonada fría');
    expect(within(screen.getByRole('region', { name: 'Asistente' })).getByRole('status')).toHaveTextContent(
      'La Esquina la vende.',
    );
    expect(link).toHaveFocus();
    expect(runs).toHaveLength(1);
  });

  it('focuses the tile that was clicked when the business has a tile in the featured row too', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([storeBusiness(), cafe]);
    vi.mocked(fetchCatalog).mockResolvedValue(storeCatalog);
    const router = renderApp();
    const link = await catalogLinkInResults();
    expect(screen.getAllByRole('link', { name: catalogLinkName })).toHaveLength(2);

    fireEvent.click(link);
    await screen.findByRole('heading', storeHeading);
    await goBack(router);

    expect(link).toHaveFocus();
  });

  it('goes back in the history from "Volver al directorio" after a tile, with no extra entry', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([storeBusiness(), cafe]);
    vi.mocked(fetchCatalog).mockResolvedValue(storeCatalog);
    const router = renderApp();
    const link = await catalogLinkInResults();
    fireEvent.click(link);
    await screen.findByRole('heading', storeHeading);
    const back = vi.spyOn(router.history, 'back');

    fireEvent.click(screen.getByRole('link', { name: 'Volver al directorio' }));

    expect(back).toHaveBeenCalledTimes(1);
    await screen.findByRole('heading', directoryHeading);
    expect(router.state.location.pathname).toBe('/');
    expect(router.history.length).toBe(2);
    expect(router.history.canGoBack()).toBe(false);
    expect(link).toHaveFocus();
  });

  it('shows the same store page again on going forward', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([storeBusiness(), cafe]);
    vi.mocked(fetchCatalog).mockResolvedValue(storeCatalog);
    const router = renderApp();
    fireEvent.click(await catalogLinkInResults());
    await screen.findByRole('heading', storeHeading);
    await goBack(router);

    await act(async () => {
      router.history.forward();
    });

    expect(await screen.findByRole('heading', storeHeading)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/store/${BUSINESS_ID}`);
  });

  it('opens / from "Volver al directorio" after a direct visit, from its top with "Todos" and no search', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([storeBusiness(), cafe]);
    vi.mocked(fetchCatalog).mockResolvedValue(storeCatalog);
    const router = renderApp(`/store/${BUSINESS_ID}`);
    await screen.findByRole('heading', storeHeading);
    const back = vi.spyOn(router.history, 'back');
    const scrollTo = vi.spyOn(window, 'scrollTo');

    fireEvent.click(screen.getByRole('link', { name: 'Volver al directorio' }));

    await screen.findByRole('heading', directoryHeading);
    expect(back).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true');
  });

  // business-editing spec, "Admin mode"; directory spec, "Store page address" and "Leaving the store page", in admin
  // mode; edit-hours-on-store-page design D-2.
  it('keeps admin mode on the way to the store page and back, with the same search, category, and tile focus', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([storeBusiness(), cafe]);
    vi.mocked(fetchCatalog).mockResolvedValue(storeCatalog);
    const router = renderApp('/?admin');
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'Esquina' } });
    fireEvent.click(screen.getByRole('button', { name: 'Panadería' }));
    const link = screen.getByRole('link', { name: catalogLinkName });

    fireEvent.click(link);

    await screen.findByRole('heading', storeHeading);
    expect(router.history.location.href).toBe(`/store/${BUSINESS_ID}?admin`);
    const [openInfo] = screen.getAllByRole('button', { name: 'Información del negocio' });
    fireEvent.click(openInfo as HTMLElement);
    const dialog = screen.getByRole('dialog', { name: 'Panadería La Esquina' });
    expect(within(dialog).getByRole('button', { name: 'Editar con IA' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

    await goBack(router);

    expect(router.history.location.href).toBe('/?admin');
    expect(screen.getByRole('searchbox')).toHaveValue('Esquina');
    expect(screen.getByRole('button', { name: 'Panadería' })).toHaveAttribute('aria-pressed', 'true');
    expect(link).toHaveFocus();
  });

  it('opens /?admin from "Volver al directorio" after a direct visit in admin mode', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([storeBusiness(), cafe]);
    vi.mocked(fetchCatalog).mockResolvedValue(storeCatalog);
    const router = renderApp(`/store/${BUSINESS_ID}?admin`);
    await screen.findByRole('heading', storeHeading);

    fireEvent.click(screen.getByRole('link', { name: 'Volver al directorio' }));

    await screen.findByRole('heading', directoryHeading);
    expect(router.history.location.href).toBe('/?admin');
    const section = screen.getByRole('region', { name: 'Todos los negocios' });
    fireEvent.click(within(section).getByRole('button', { name: 'Ver detalles de Café del Río' }));
    const dialog = screen.getByRole('dialog', { name: 'Café del Río' });
    expect(within(dialog).getByRole('button', { name: 'Editar con IA' })).toBeInTheDocument();
  });

  it('adds nothing to the addresses outside admin mode', async () => {
    vi.mocked(fetchBusinesses).mockResolvedValue([storeBusiness(), cafe]);
    vi.mocked(fetchCatalog).mockResolvedValue(storeCatalog);
    const router = renderApp();

    fireEvent.click(await catalogLinkInResults());
    await screen.findByRole('heading', storeHeading);
    expect(router.history.location.href).toBe(`/store/${BUSINESS_ID}`);

    fireEvent.click(screen.getByRole('link', { name: 'Volver al directorio' }));
    await screen.findByRole('heading', directoryHeading);
    expect(router.history.location.href).toBe('/');
  });
});
