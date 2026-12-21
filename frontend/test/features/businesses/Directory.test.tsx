import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses, type Business } from '../../../src/api/businesses.ts';
import { Directory } from '../../../src/features/businesses/Directory.tsx';
import { createQueryClient } from '../../../src/queryClient.ts';
import { renderWithRouter } from '../../renderWithRouter.tsx';
import { card } from '../assistant/assistantFixtures.ts';
import { fakeAssistant } from '../assistant/fakeAssistant.ts';

vi.mock('../../../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
vi.mock('../../../src/api/assistant.ts', () => ({ streamAssistant: vi.fn() }));

const fetchBusinessesMock = vi.mocked(fetchBusinesses);

// Spec 001 data, kept from BusinessList.test.tsx.
const businesses: Business[] = [
  {
    id: '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10',
    name: 'Panadería La Esquina',
    category: 'Bakery',
    locationSummary: 'Centro Comercial Plaza, local 12',
    hasPhysicalStore: true,
    whatsappNumber: '573001234567',
    websiteUrl: null,
    openingHours: [],
    mapsUrl: null,
    description: null,
    instagramUrl: null,
    hasCatalog: false,
    closedOn: null,
    storeName: null,
  },
  {
    id: '7c1d0f35-2b8e-4e57-a1a4-5f0e3b9c6d22',
    name: 'Dulces de Ana',
    category: 'Desserts',
    locationSummary: 'Alameda del Río, home delivery',
    hasPhysicalStore: false,
    whatsappNumber: null,
    websiteUrl: null,
    openingHours: [],
    mapsUrl: null,
    description: null,
    instagramUrl: null,
    hasCatalog: false,
    closedOn: null,
    storeName: null,
  },
];

// Spec 003 data: categories with spelling variants, stores, and delivery-only businesses.
const neighborhood: Business[] = [
  { id: 'cafe', name: 'Café del Río', category: 'Cafetería', locationSummary: 'Torre 1', hasPhysicalStore: true, whatsappNumber: '573001111111', websiteUrl: null, openingHours: [], mapsUrl: null, description: null, instagramUrl: null, hasCatalog: false, closedOn: null, storeName: null },
  { id: 'bakery', name: 'La Esquina', category: 'Panadería', locationSummary: 'Torre 2', hasPhysicalStore: true, whatsappNumber: null, websiteUrl: null, openingHours: [], mapsUrl: null, description: null, instagramUrl: null, hasCatalog: false, closedOn: null, storeName: null },
  { id: 'desserts', name: 'Dulces de Ana', category: 'Postres', locationSummary: 'Torre 3', hasPhysicalStore: false, whatsappNumber: null, websiteUrl: null, openingHours: [], mapsUrl: null, description: null, instagramUrl: null, hasCatalog: false, closedOn: null, storeName: null },
  { id: 'coffee', name: 'Tinto Express', category: 'cafeteria', locationSummary: 'Torre 4', hasPhysicalStore: false, whatsappNumber: null, websiteUrl: null, openingHours: [], mapsUrl: null, description: null, instagramUrl: null, hasCatalog: false, closedOn: null, storeName: null },
];

const errorMessage = 'No pudimos cargar los negocios. Inténtalo de nuevo.';
const title = 'Negocios en Alameda del Río';

function renderDirectory(queryClient: QueryClient = createQueryClient()) {
  return renderWithRouter(
    <QueryClientProvider client={queryClient}>
      <Directory />
    </QueryClientProvider>,
  );
}

// Lets the first load and its 2 automatic retries (1 s apart) run, then lets React re-render.
async function runAllRetries() {
  await act(() => vi.advanceTimersByTimeAsync(2050));
}

function resultsSection(name = 'Todos los negocios') {
  return screen.getByRole('region', { name });
}

function tileNames(container: HTMLElement) {
  return within(container)
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);
}

afterEach(() => {
  fetchBusinessesMock.mockReset();
  vi.useRealTimers();
});

// Moved from BusinessList.test.tsx (spec 001). Assertions are kept; plan 003 section 8 lists what changed.
describe('Directory: spec 001 states', () => {
  it('shows "Cargando…" while the list is loading', async () => {
    fetchBusinessesMock.mockReturnValue(new Promise(() => {}));

    renderDirectory();

    expect(await screen.findByRole('status')).toHaveTextContent('Cargando…');
  });

  it('shows one tile per business in API order inside the results section', async () => {
    fetchBusinessesMock.mockResolvedValue(businesses);

    renderDirectory();

    const section = await screen.findByRole('region', { name: 'Todos los negocios' });
    expect(tileNames(section)).toEqual(['Panadería La Esquina', 'Dulces de Ana']);
    expect(within(section).getByRole('list').querySelectorAll(':scope > li')).toHaveLength(2);
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('shows the empty message when there are no businesses', async () => {
    fetchBusinessesMock.mockResolvedValue([]);

    renderDirectory();

    expect(await screen.findByText('Aún no hay negocios disponibles')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows the error message and "Reintentar" after the retries fail', async () => {
    vi.useFakeTimers();
    fetchBusinessesMock.mockRejectedValue(new Error('network down'));

    renderDirectory();
    await runAllRetries();

    expect(fetchBusinessesMock).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('alert')).toHaveTextContent(errorMessage);
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('loads again and shows the list when "Reintentar" is clicked', async () => {
    vi.useFakeTimers();
    fetchBusinessesMock.mockRejectedValue(new Error('network down'));

    renderDirectory();
    await runAllRetries();
    fetchBusinessesMock.mockResolvedValue(businesses);

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await act(() => vi.advanceTimersByTimeAsync(50));

    expect(fetchBusinessesMock).toHaveBeenCalledTimes(4);
    expect(within(resultsSection()).getByRole('heading', { name: 'Panadería La Esquina' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows no technical details in the error view', async () => {
    vi.useFakeTimers();
    fetchBusinessesMock.mockRejectedValue(new Error('GET /businesses failed with status 500'));

    renderDirectory();
    await runAllRetries();

    // AC-6.4: the content is the friendly message and the button, nothing else (the header only has the title).
    expect(screen.getByRole('main').textContent).toBe(`${errorMessage}Reintentar`);
    expect(screen.getByRole('banner').textContent).toBe(title);
  });
});

describe('Directory: header', () => {
  it('shows the h1 title and no search field while loading', async () => {
    fetchBusinessesMock.mockReturnValue(new Promise(() => {}));

    renderDirectory();

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('shows the h1 title and no search field on error', async () => {
    vi.useFakeTimers();
    fetchBusinessesMock.mockRejectedValue(new Error('network down'));

    renderDirectory();
    await runAllRetries();

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('shows the h1 title and no search field or filter when the list is empty', async () => {
    fetchBusinessesMock.mockResolvedValue([]);

    renderDirectory();
    await screen.findByText('Aún no hay negocios disponibles');

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Categorías' })).not.toBeInTheDocument();
  });

  it('shows the h1 title and the search field in the header when the list is loaded', async () => {
    fetchBusinessesMock.mockResolvedValue(neighborhood);

    renderDirectory();

    const header = await screen.findByRole('banner');
    expect(within(header).getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(await within(header).findByRole('searchbox', { name: 'Buscar negocios' })).toBeInTheDocument();
  });
});

describe('Directory: filtering', () => {
  it('filters the results and updates the count while typing', async () => {
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory();
    const search = await screen.findByRole('searchbox');
    expect(within(resultsSection()).getByRole('status')).toHaveTextContent('4 negocios');

    fireEvent.change(search, { target: { value: 'dulces' } });

    expect(tileNames(resultsSection('Resultados'))).toEqual(['Dulces de Ana']);
    expect(within(resultsSection('Resultados')).getByRole('status')).toHaveTextContent('1 negocio');
  });

  // directory spec, "Full list", scenarios "Section title" and "Section title while searching".
  it('titles the section "Resultados" only while the field has text, with a category or without it', async () => {
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory();
    const search = await screen.findByRole('searchbox');

    fireEvent.change(search, { target: { value: 'c' } });
    expect(tileNames(resultsSection('Resultados'))).toEqual(['Café del Río', 'Dulces de Ana', 'Tinto Express']);

    fireEvent.click(screen.getByRole('button', { name: 'Cafetería' }));
    expect(tileNames(resultsSection('Resultados'))).toEqual(['Café del Río', 'Tinto Express']);

    fireEvent.change(search, { target: { value: '  ' } });
    expect(resultsSection('Todos los negocios')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cafetería' }));
    expect(resultsSection('Cafetería')).toBeInTheDocument();
  });

  // directory spec, "Search", scenarios "Highlight" and "Highlight and assistive technology".
  it('highlights the match in the name and the category, and keeps the accessible names', async () => {
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory();
    const search = await screen.findByRole('searchbox');

    fireEvent.change(search, { target: { value: 'cafe' } });

    const section = resultsSection('Resultados');
    const tile = within(section).getByRole('button', { name: 'Ver detalles de Café del Río' }).closest('article');
    expect([...(tile?.querySelectorAll('mark') ?? [])].map((mark) => mark.textContent)).toEqual(['Café', 'Cafe']);
    expect(within(section).getByRole('heading', { level: 3, name: 'Café del Río' })).toBeInTheDocument();

    fireEvent.change(search, { target: { value: '' } });
    expect(document.querySelector('mark')).toBeNull();
  });

  it('filters the results by category and titles the section with it', async () => {
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory();
    await screen.findByRole('searchbox');

    fireEvent.click(screen.getByRole('button', { name: 'Cafetería' }));

    const section = resultsSection('Cafetería');
    expect(within(section).getByRole('heading', { level: 2 })).toHaveTextContent('Cafetería');
    expect(tileNames(section)).toEqual(['Café del Río', 'Tinto Express']);
    expect(screen.getByRole('button', { name: 'Cafetería' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the search field and the filter visible when nothing matches', async () => {
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory();
    const search = await screen.findByRole('searchbox');

    // Under 3 characters the assistant section is not shown, so nothing else says that nothing matches.
    fireEvent.change(search, { target: { value: ' zz ' } });

    expect(screen.getByText('No encontramos negocios')).toBeInTheDocument();
    expect(screen.getByText('Prueba con otra búsqueda o categoría.')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue(' zz ');
    expect(screen.getByRole('navigation', { name: 'Categorías' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });

  // directory spec, "Full list", scenario "Nothing matches while the assistant is shown".
  it('shows no list and no message when nothing matches 3 characters or more', async () => {
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory();
    const search = await screen.findByRole('searchbox');

    fireEvent.change(search, { target: { value: 'zapatería' } });

    expect(screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual(['Asistente']);
    expect(screen.queryByText('No encontramos negocios')).not.toBeInTheDocument();
    expect(screen.queryByText('Prueba con otra búsqueda o categoría.')).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('zapatería');
    expect(screen.getByRole('navigation', { name: 'Categorías' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });
});

describe('Directory: featured section', () => {
  const featured = () => screen.queryByRole('region', { name: 'Visítalos en su tienda' });

  it('shows the businesses with a store when there is no filter', async () => {
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory();
    await screen.findByRole('searchbox');

    const section = featured();
    expect(section).not.toBeNull();
    expect(tileNames(section as HTMLElement)).toEqual(['Café del Río', 'La Esquina']);
  });

  it('is hidden while a category is selected', async () => {
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory();
    await screen.findByRole('searchbox');

    fireEvent.click(screen.getByRole('button', { name: 'Panadería' }));

    expect(featured()).not.toBeInTheDocument();
  });

  it('is hidden while the search has text', async () => {
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory();
    const search = await screen.findByRole('searchbox');

    fireEvent.change(search, { target: { value: 'cafe' } });

    expect(featured()).not.toBeInTheDocument();
  });
});

describe('Directory: reload', () => {
  it('selects "Todos" and shows every business when a reload drops the selected category (AC-3.10)', async () => {
    const queryClient = createQueryClient();
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory(queryClient);
    await screen.findByRole('searchbox');
    fireEvent.click(screen.getByRole('button', { name: 'Postres' }));
    expect(resultsSection('Postres')).toBeInTheDocument();

    const withoutDesserts = neighborhood.filter((business) => business.category !== 'Postres');
    fetchBusinessesMock.mockResolvedValue(withoutDesserts);
    await act(() => queryClient.refetchQueries());

    // TanStack Query notifies components on a later tick, so wait for the new data to render.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Postres' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true');
    expect(tileNames(resultsSection())).toEqual(['Café del Río', 'La Esquina', 'Tinto Express']);
  });
});

// directory spec, "Business tile", scenarios "Opening the store page" and "Admin mode"; add-store-page design D-6.
describe('Directory: tiles of businesses with a catalog', () => {
  const BAKERY_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';
  const withCatalog: Business[] = businesses.map((business) =>
    business.id === BAKERY_ID ? { ...business, hasCatalog: true } : business,
  );

  function renderDirectoryInRouter(path = '/') {
    return renderWithRouter(
      <QueryClientProvider client={createQueryClient()}>
        <Directory />
      </QueryClientProvider>,
      { path },
    );
  }

  async function catalogLinkInResults() {
    const section = await screen.findByRole('region', { name: 'Todos los negocios' });
    return within(section).getByRole('link', { name: 'Ver catálogo de Panadería La Esquina' });
  }

  it('opens the store page on a plain click, and opens no dialog', async () => {
    fetchBusinessesMock.mockResolvedValue(withCatalog);
    const { router } = renderDirectoryInRouter();

    fireEvent.click(await catalogLinkInResults());

    await waitFor(() => expect(router.state.location.pathname).toBe(`/store/${BAKERY_ID}`));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass('overflow-hidden');
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
  ])('does not navigate in the app on a click with %s, which the browser opens in a new tab', async (_key, modifier) => {
    fetchBusinessesMock.mockResolvedValue(withCatalog);
    const { router } = renderDirectoryInRouter();
    const link = await catalogLinkInResults();
    // jsdom would try to follow the link itself; the listener runs after React's, on the document.
    const prevent = (event: Event) => event.preventDefault();
    document.addEventListener('click', prevent);

    fireEvent.click(link, modifier);
    await act(async () => {});
    document.removeEventListener('click', prevent);

    expect(router.history.location.pathname).toBe('/');
    expect(router.state.location.pathname).toBe('/');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the store page in admin mode from a tile with a catalog, and opens no dialog', async () => {
    fetchBusinessesMock.mockResolvedValue(withCatalog);
    const { router } = renderDirectoryInRouter('/?admin');

    fireEvent.click(await catalogLinkInResults());

    await waitFor(() => expect(router.state.location.href).toBe(`/store/${BAKERY_ID}?admin`));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the detail dialog, with "Editar con IA" and no switch, from a tile without a catalog in admin mode', async () => {
    fetchBusinessesMock.mockResolvedValue(withCatalog);
    const { router } = renderDirectoryInRouter('/?admin');
    const section = await screen.findByRole('region', { name: 'Todos los negocios' });

    fireEvent.click(within(section).getByRole('button', { name: 'Ver detalles de Dulces de Ana' }));

    const dialog = screen.getByRole('dialog', { name: 'Dulces de Ana' });
    expect(within(dialog).getByRole('button', { name: 'Editar con IA' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch')).not.toBeInTheDocument();
    expect(router.state.location.href).toBe('/?admin');
  });
});

// directory spec, "Business tile", scenario "Open status", and "Store open status", scenario "Time passes";
// add-store-open-status design D-7: one clock for the whole directory.
describe('Directory: open status on catalog tiles', () => {
  const BAKERY_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';
  // The bakery has a catalog and opens on Saturday from 08:00 to 14:00; Dulces de Ana has neither.
  const withHours: Business[] = businesses.map((business) =>
    business.id === BAKERY_ID
      ? { ...business, hasCatalog: true, openingHours: [{ dayOfWeek: 6, opens: '08:00', closes: '14:00' }] }
      : business,
  );

  async function bakeryTileInResults(): Promise<HTMLElement> {
    const section = await screen.findByRole('region', { name: 'Todos los negocios' });
    const tile = within(section).getByRole('link', { name: 'Ver catálogo de Panadería La Esquina' }).closest('article');
    expect(tile).not.toBeNull();
    return tile as HTMLElement;
  }

  it('shows the status of a catalog business with hours, and changes it when the store closes', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    // Saturday 13:59:30 in Colombia.
    vi.setSystemTime(new Date('2026-12-05T18:59:30Z'));
    fetchBusinessesMock.mockResolvedValue(withHours);
    renderWithRouter(
      <QueryClientProvider client={createQueryClient()}>
        <Directory />
      </QueryClientProvider>,
    );

    const tile = await bakeryTileInResults();
    expect(tile).toHaveTextContent('Abierto');
    expect(within(resultsSection()).queryAllByText(/^(Abierto|Cerrado)$/)).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(tile).toHaveTextContent('Cerrado');
    expect(tile).not.toHaveTextContent('Abierto');
  });
});

// directory spec, "Store open status", scenario "Businesses without a catalog"; add-store-open-status design D-12.
describe('Directory: open status on tiles without a catalog', () => {
  // Dulces de Ana has no catalog, and opens on Saturday from 08:00 to 14:00.
  const withHours: Business[] = businesses.map((business) =>
    business.name === 'Dulces de Ana'
      ? { ...business, openingHours: [{ dayOfWeek: 6, opens: '08:00', closes: '14:00' }] }
      : business,
  );

  it('shows the status of a business without a catalog, and changes it when it closes', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    // Saturday 13:59:30 in Colombia.
    vi.setSystemTime(new Date('2026-12-05T18:59:30Z'));
    fetchBusinessesMock.mockResolvedValue(withHours);
    renderWithRouter(
      <QueryClientProvider client={createQueryClient()}>
        <Directory />
      </QueryClientProvider>,
    );

    const section = await screen.findByRole('region', { name: 'Todos los negocios' });
    const tile = within(section).getByRole('button', { name: 'Ver detalles de Dulces de Ana' }).closest('article');
    expect(tile).not.toBeNull();
    expect(tile).toHaveTextContent('Abierto');
    expect(tile).not.toHaveTextContent('Catálogo');

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(tile).toHaveTextContent('Cerrado');
    expect(tile).not.toHaveTextContent('Abierto');
  });
});

// directory spec, "Screen layout", "Category filter", and "Full list"; directory-assistant spec, "Assistant section",
// "Assistant runs", and "Assistant cards".
describe('Directory: the assistant', () => {
  const ASSISTANT = { name: 'Asistente' } as const;

  /** The loaded directory, and what the visitor does in its search field. */
  async function renderLoaded(list: Business[] = neighborhood) {
    const runs = fakeAssistant();
    fetchBusinessesMock.mockResolvedValue(list);
    renderDirectory();
    const search = await screen.findByRole('searchbox');
    const type = (text: string) => fireEvent.change(search, { target: { value: text } });
    return {
      runs,
      type,
      ask: async (text: string) => {
        type(text);
        fireEvent.keyDown(search, { key: 'Enter' });
        await act(async () => {});
      },
    };
  }

  const assistantSection = () => screen.getByRole('region', ASSISTANT);

  /** The tile of a business in the results, once the assistant's answer has added it. */
  const findTile = async (name: string) =>
    (await screen.findByRole('heading', { level: 3, name })).closest('article') as HTMLElement;

  /** The labels of the categories that can be selected. */
  const enabledCategories = () =>
    within(screen.getByRole('navigation', { name: 'Categorías' }))
      .getAllByRole('button')
      .filter((button) => !(button as HTMLButtonElement).disabled)
      .map((button) => button.textContent);

  it('shows the section before the list only with 3 characters or more', async () => {
    const { type } = await renderLoaded();
    expect(screen.queryByRole('region', ASSISTANT)).not.toBeInTheDocument();

    type(' ca ');
    expect(screen.queryByRole('region', ASSISTANT)).not.toBeInTheDocument();

    type('caf');
    expect(assistantSection().compareDocumentPosition(resultsSection('Resultados'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(assistantSection()).toHaveTextContent('Buscar con el asistente ↵');
  });

  it('asks after a pause in the typing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const runs = fakeAssistant();
    fetchBusinessesMock.mockResolvedValue(neighborhood);
    renderDirectory();
    await act(() => vi.advanceTimersByTimeAsync(0));

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pizza hawaiana' } });
    await act(() => vi.advanceTimersByTimeAsync(750));

    expect(runs.map((run) => run.request)).toEqual([{ question: 'pizza hawaiana', trigger: 'pause' }]);
    expect(assistantSection()).toHaveTextContent('Buscando en el directorio…');
  });

  it('shows the answer, removes it on typing again, and the section on clearing', async () => {
    const { runs, ask, type } = await renderLoaded();
    await ask('pizza hawaiana');

    runs[0]?.answer('Dulces de Ana vende pizza hawaiana.', [card({ id: 'desserts' })]);
    await findTile('Dulces de Ana');
    expect(within(assistantSection()).getByRole('status')).toHaveTextContent('Dulces de Ana vende pizza hawaiana.');

    type('pizza hawaiana f');
    expect(assistantSection().textContent).toBe('Buscar con el asistente ↵');

    fireEvent.click(screen.getByRole('button', { name: 'Borrar búsqueda' }));
    expect(screen.queryByRole('region', ASSISTANT)).not.toBeInTheDocument();
  });

  // directory spec, "Full list", scenarios "The assistant adds businesses" and "The same business from both".
  it('adds the businesses it cites after the matches, each business once, and counts them', async () => {
    const { runs, ask } = await renderLoaded();
    await ask('cafe');
    expect(tileNames(resultsSection('Resultados'))).toEqual(['Café del Río', 'Tinto Express']);

    runs[0]?.answer('Tinto Express y Dulces de Ana.', [card({ id: 'desserts' }), card({ id: 'coffee' })]);
    await findTile('Dulces de Ana');

    expect(tileNames(resultsSection('Resultados'))).toEqual(['Café del Río', 'Tinto Express', 'Dulces de Ana']);
    expect(within(resultsSection('Resultados')).getByRole('status')).toHaveTextContent('3 negocios');
  });

  // directory-assistant spec, "Grounded citations": a card links where the tile of its business does, to its store
  // address with the name (directory spec, "Store page address"; add-store-slugs design D-6).
  it('links the tile of a cited business with a store name to /store/{name}', async () => {
    const named = neighborhood.map((business) =>
      business.id === 'desserts' ? { ...business, hasCatalog: true, storeName: 'dulces_de_ana' } : business,
    );
    const { runs, ask } = await renderLoaded(named);
    await ask('pizza hawaiana');

    runs[0]?.answer('Dulces de Ana vende pizza hawaiana.', [card({ id: 'desserts', hasCatalog: true, storeName: 'dulces_de_ana' })]);
    const tile = await findTile('Dulces de Ana');

    expect(within(tile).getByRole('link', { name: 'Ver catálogo de Dulces de Ana' })).toHaveAttribute(
      'href',
      '/store/dulces_de_ana',
    );
  });

  it('adds the retrieved businesses of a fallback', async () => {
    const { runs, ask } = await renderLoaded();
    await ask('pizza hawaiana');

    runs[0]?.emit({ type: 'fallback', cards: [card({ id: 'bakery' })] });
    await findTile('La Esquina');

    expect(tileNames(resultsSection('Resultados'))).toEqual(['La Esquina']);
    expect(assistantSection()).toHaveTextContent('El asistente no está disponible en este momento.');
  });

  // directory-assistant spec, "Assistant cards", scenario "Data of the tile"; directory spec, "Business tile", scenario
  // "Cited product".
  it('shows the cited product on the tile, of a match too, and the business as it is loaded', async () => {
    const { runs, ask } = await renderLoaded();
    const product = { id: 'p', name: 'Tinto', variant: null, price: 0, priceNote: null, currency: 'COP' as const };
    await ask('cafe');

    runs[0]?.answer('Tinto Express.', [
      card({ id: 'coffee', name: 'Otro nombre', product }),
      card({ id: 'desserts', product: { ...product, name: 'Torta' } }),
    ]);

    expect(await findTile('Dulces de Ana')).toHaveTextContent('Torta · Gratis');
    expect(await findTile('Tinto Express')).toHaveTextContent('Tinto · Gratis');
    expect(await findTile('Café del Río')).not.toHaveTextContent('Gratis');
    expect(screen.queryByText('Otro nombre')).not.toBeInTheDocument();
  });

  // directory spec, "Full list", scenario "Typing again removes what the assistant added".
  it('removes what it added on typing again', async () => {
    const { runs, ask, type } = await renderLoaded();
    await ask('cafe');
    runs[0]?.answer('Dulces de Ana.', [card({ id: 'desserts' })]);
    await findTile('Dulces de Ana');

    type('cafet');

    expect(tileNames(resultsSection('Resultados'))).toEqual(['Café del Río', 'Tinto Express']);
  });

  // directory spec, "Category filter", scenarios "Categories without results" and "The assistant adds a category".
  it('disables the categories without results while searching, and enables those it adds', async () => {
    const { runs, ask, type } = await renderLoaded();
    const all = ['Todos', 'Cafetería', 'Panadería', 'Postres'];
    expect(enabledCategories()).toEqual(all);

    await ask('cafe');
    expect(enabledCategories()).toEqual(['Todos', 'Cafetería']);

    runs[0]?.answer('Dulces de Ana.', [card({ id: 'desserts' })]);
    await findTile('Dulces de Ana');
    expect(enabledCategories()).toEqual(['Todos', 'Cafetería', 'Postres']);

    // The options depend on every result, not only on those of the selected category.
    fireEvent.click(screen.getByRole('button', { name: 'Postres' }));
    expect(enabledCategories()).toEqual(['Todos', 'Cafetería', 'Postres']);

    type('');
    expect(enabledCategories()).toEqual(all);
  });

  // directory spec, "Category filter", scenario "Typing returns to all".
  it('selects "Todos" on typing', async () => {
    const { type } = await renderLoaded();
    const todos = () => screen.getByRole('button', { name: 'Todos' });
    fireEvent.click(screen.getByRole('button', { name: 'Postres' }));
    expect(todos()).toHaveAttribute('aria-pressed', 'false');

    type('cafe');

    expect(todos()).toHaveAttribute('aria-pressed', 'true');
    expect(tileNames(resultsSection('Resultados'))).toEqual(['Café del Río', 'Tinto Express']);
  });

  it('opens the detail dialog from a tile it added, and gives the focus back to it', async () => {
    const { runs, ask } = await renderLoaded();
    await ask('pizza');
    runs[0]?.answer('Dulces de Ana.', [card({ id: 'desserts' })]);
    const button = within(await findTile('Dulces de Ana')).getByRole('button', { name: 'Ver detalles de Dulces de Ana' });

    fireEvent.click(button);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Dulces de Ana');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(button).toHaveFocus();
  });

  // directory spec, "Category filter", scenarios "Category and search together" and "The assistant ignores the category".
  it('filters what it added by category, which neither starts, cancels, nor informs a run', async () => {
    const { runs, ask } = await renderLoaded();
    await ask('cafe');
    fireEvent.click(screen.getByRole('button', { name: 'Cafetería' }));

    runs[0]?.answer('Dulces de Ana vende.', [card({ id: 'desserts' })]);
    await waitFor(() => expect(within(assistantSection()).getByRole('status')).toHaveTextContent('Dulces de Ana vende.'));
    expect(tileNames(resultsSection('Resultados'))).toEqual(['Café del Río', 'Tinto Express']);

    fireEvent.click(screen.getByRole('button', { name: 'Postres' }));
    expect(tileNames(resultsSection('Resultados'))).toEqual(['Dulces de Ana']);
    expect(within(assistantSection()).getByRole('status')).toHaveTextContent('Dulces de Ana vende.');

    expect(runs.map((run) => run.request)).toEqual([{ question: 'cafe', trigger: 'enter' }]);
    expect(runs[0]?.signal.aborted).toBe(false);
  });
});
