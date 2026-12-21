import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses, type Business } from '../../../src/api/businesses.ts';
import { CatalogNotFoundError, fetchCatalog, type Catalog } from '../../../src/api/catalog.ts';
import { saveClosedToday } from '../../../src/api/closedToday.ts';
import { interpretOpeningHours, saveOpeningHours } from '../../../src/api/openingHours.ts';
import { setAdminKey } from '../../../src/features/businesses/adminKey.ts';
import {
  BUSINESS_ID,
  catalogProduct,
  renderStorePage,
  SATURDAY,
  storeBusiness,
  storeCatalog,
} from './storeFixtures.tsx';

vi.mock('../../../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
// Keep the real CatalogNotFoundError, so the page can recognize it.
vi.mock('../../../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(),
}));
vi.mock('../../../src/api/closedToday.ts', () => ({ saveClosedToday: vi.fn() }));
vi.mock('../../../src/api/openingHours.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/openingHours.ts')>()),
  interpretOpeningHours: vi.fn(),
  saveOpeningHours: vi.fn(),
}));

const fetchBusinessesMock = vi.mocked(fetchBusinesses);
const fetchCatalogMock = vi.mocked(fetchCatalog);

const DIRECTORY_TITLE = 'Directorio de Alameda del Río';
const loadError = 'No pudimos cargar el catálogo. Inténtalo de nuevo.';

function never<T>(): Promise<T> {
  return new Promise<T>(() => {});
}

beforeEach(() => {
  document.title = DIRECTORY_TITLE;
  // A fixed clock for every test, inside the fixture's hours, so ordering works whatever day the tests run
  // (directory spec, "Store page while closed"). Only Date is faked: the page's waits keep their real timers.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SATURDAY);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  sessionStorage.clear();
  fetchBusinessesMock.mockReset();
  fetchCatalogMock.mockReset();
});

// directory spec, "Store page states"; add-store-page design D-7.
describe('StorePage states', () => {
  it('shows "Cargando…" while the business list is pending', async () => {
    fetchBusinessesMock.mockReturnValue(never());
    fetchCatalogMock.mockResolvedValue(storeCatalog);

    renderStorePage();

    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
  });

  it('shows "Cargando…" while the catalog is pending', async () => {
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
    fetchCatalogMock.mockReturnValue(never());

    renderStorePage();

    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('shows the page once both have arrived', async () => {
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
    fetchCatalogMock.mockResolvedValue(storeCatalog);

    renderStorePage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Panadería La Esquina' })).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
    expect(fetchCatalogMock).toHaveBeenCalledWith(BUSINESS_ID);
  });

  it.each([
    ['the business list', () => fetchBusinessesMock.mockRejectedValue(new Error('GET /businesses failed with status 500'))],
    ['the catalog', () => fetchCatalogMock.mockRejectedValue(new Error('GET /catalog failed with status 500'))],
  ])('shows the load error with no technical detail after the retries of %s', async (_load, fail) => {
    vi.useFakeTimers();
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
    fetchCatalogMock.mockResolvedValue(storeCatalog);
    fail();

    renderStorePage();
    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(screen.queryByText(loadError)).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(2050));

    expect(screen.getByText(loadError)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.queryByText(/status 500/)).not.toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('loads both again on "Reintentar", showing "Cargando…" and then the page', async () => {
    vi.useFakeTimers();
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
    fetchCatalogMock.mockRejectedValue(new Error('GET /catalog failed with status 500'));

    renderStorePage();
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(screen.getByText(loadError)).toBeInTheDocument();
    const listCalls = fetchBusinessesMock.mock.calls.length;
    const catalogCalls = fetchCatalogMock.mock.calls.length;

    let answerCatalog: (catalog: Catalog) => void = () => {};
    fetchCatalogMock.mockReturnValue(new Promise((resolve) => (answerCatalog = resolve)));
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    expect(screen.queryByText(loadError)).not.toBeInTheDocument();

    answerCatalog(storeCatalog);
    await act(() => vi.advanceTimersByTimeAsync(10));

    expect(fetchBusinessesMock.mock.calls.length).toBe(listCalls + 1);
    expect(fetchCatalogMock.mock.calls.length).toBe(catalogCalls + 1);
    expect(screen.getByRole('heading', { level: 1, name: 'Panadería La Esquina' })).toBeInTheDocument();
  });

  describe('not found', () => {
    async function expectNotFound() {
      expect(await screen.findByText('No encontramos este negocio')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Ver todos los negocios' })).toHaveAttribute('href', '/');
      expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
    }

    // add-store-slugs design D-5: an address that is not an id is a store name, so the list decides.
    it('shows for an address that is not an id and no business has as its store name, never asking the catalog API', async () => {
      fetchBusinessesMock.mockResolvedValue([storeBusiness()]);

      renderStorePage('abc');

      await expectNotFound();
      expect(fetchCatalogMock).not.toHaveBeenCalled();
    });

    it('shows for an id that the business list does not have', async () => {
      fetchBusinessesMock.mockResolvedValue([storeBusiness({ id: '7c1d0f35-2b8e-4e57-a1a4-5f0e3b9c6d22' })]);
      fetchCatalogMock.mockReturnValue(never());

      renderStorePage();

      await expectNotFound();
    });

    // Scenario "Not found in admin mode".
    it('links to the directory in admin mode when the page is in admin mode', async () => {
      fetchBusinessesMock.mockResolvedValue([storeBusiness()]);

      renderStorePage('abc', { adminMode: true });

      expect(await screen.findByText('No encontramos este negocio')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Ver todos los negocios' })).toHaveAttribute('href', '/?admin');
    });

    it('shows at once, with no automatic retry, when the catalog route answers 404', async () => {
      vi.useFakeTimers();
      fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
      fetchCatalogMock.mockRejectedValue(new CatalogNotFoundError());

      renderStorePage();
      await act(() => vi.advanceTimersByTimeAsync(50));

      expect(screen.getByText('No encontramos este negocio')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Ver todos los negocios' })).toHaveAttribute('href', '/');
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(fetchCatalogMock).toHaveBeenCalledTimes(1);
    });
  });

  it('shows "Este negocio aún no tiene catálogo." for an empty catalog, with no category bar and no order', async () => {
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
    fetchCatalogMock.mockResolvedValue({ currency: null, products: [] });

    renderStorePage();

    expect(await screen.findByText('Este negocio aún no tiene catálogo.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Panadería La Esquina' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Categorías del catálogo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tu pedido' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver pedido' })).not.toBeInTheDocument();
  });
});

// directory spec, "Store page address" and "Store page states", with a store name; add-store-slugs design D-5.
describe('StorePage by store name', () => {
  const OTHER_ID = '7c1d0f35-2b8e-4e57-a1a4-5f0e3b9c6d22';
  const heading = { level: 1, name: 'Panadería La Esquina' } as const;
  const named = (overrides: Partial<Business> = {}) => storeBusiness({ storeName: 'la_esquina', ...overrides });
  const other = storeBusiness({ id: OTHER_ID, name: 'Otra Tienda', storeName: 'otra_tienda' });

  async function expectNotFoundWithoutCatalog() {
    expect(await screen.findByText('No encontramos este negocio')).toBeInTheDocument();
    expect(fetchCatalogMock).not.toHaveBeenCalled();
  }

  // Scenario "Opening the address with a name".
  it('shows the page of the business with that name, asks for its catalog by id, and keeps the address', async () => {
    fetchBusinessesMock.mockResolvedValue([other, named()]);
    fetchCatalogMock.mockResolvedValue(storeCatalog);

    const { router } = renderStorePage('la_esquina');

    expect(await screen.findByRole('heading', heading)).toBeInTheDocument();
    expect(fetchCatalogMock).toHaveBeenCalledTimes(1);
    expect(fetchCatalogMock).toHaveBeenCalledWith(BUSINESS_ID);
    expect(router.state.location.pathname).toBe('/store/la_esquina');
    expect(document.title).toBe('Panadería La Esquina · Directorio de Alameda del Río');
  });

  it('asks for the catalog only after the list arrives, showing "Cargando…" until then', async () => {
    let answerList: (businesses: Business[]) => void = () => {};
    fetchBusinessesMock.mockReturnValue(new Promise((resolve) => (answerList = resolve)));
    fetchCatalogMock.mockResolvedValue(storeCatalog);

    renderStorePage('la_esquina');

    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    expect(fetchCatalogMock).not.toHaveBeenCalled();
    await act(async () => answerList([named()]));
    expect(await screen.findByRole('heading', heading)).toBeInTheDocument();
    expect(fetchCatalogMock).toHaveBeenCalledWith(BUSINESS_ID);
  });

  // Scenario "A name written with capital letters".
  it('finds the name written with capital letters, and keeps the address as written', async () => {
    fetchBusinessesMock.mockResolvedValue([named()]);
    fetchCatalogMock.mockResolvedValue(storeCatalog);

    const { router } = renderStorePage('La_Esquina');

    expect(await screen.findByRole('heading', heading)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/store/La_Esquina');
  });

  // Scenario "The address with the id of a business with a name".
  it('still shows the page at /store/{id} of a business with a name, and keeps that address', async () => {
    fetchBusinessesMock.mockResolvedValue([named()]);
    fetchCatalogMock.mockResolvedValue(storeCatalog);

    const { router } = renderStorePage(BUSINESS_ID);

    expect(await screen.findByRole('heading', heading)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/store/${BUSINESS_ID}`);
  });

  // Scenarios "Not found" and "A name that was changed".
  it('shows the not-found message for a name no business has, without asking for a catalog', async () => {
    fetchBusinessesMock.mockResolvedValue([named(), other]);

    renderStorePage('nombre_viejo');

    await expectNotFoundWithoutCatalog();
  });

  it('shows the not-found message for the name of a business without a published catalog', async () => {
    fetchBusinessesMock.mockResolvedValue([named({ hasCatalog: false })]);

    renderStorePage('la_esquina');

    await expectNotFoundWithoutCatalog();
  });

  // Scenario "Opening the address directly in admin mode".
  it('shows the page in admin mode at /store/{name}?admin', async () => {
    fetchBusinessesMock.mockResolvedValue([named()]);
    fetchCatalogMock.mockResolvedValue(storeCatalog);

    const { router } = renderStorePage('la_esquina', { adminMode: true });

    expect(await screen.findByRole('heading', heading)).toBeInTheDocument();
    expect(router.state.location.href).toBe('/store/la_esquina?admin');
    expect(screen.getByRole('link', { name: 'Volver al directorio' })).toHaveAttribute('href', '/?admin');
  });

  // Scenario "The same page by either address": the order is kept by business id ("Store page order memory").
  it('keeps the same order at /store/{id} and /store/{name}', async () => {
    const byId = await renderLoadedPage(named());
    fireEvent.click(within(catalogSection('Bebidas')).getByRole('button', { name: 'Agregar Limonada' }));
    byId.unmount();

    renderStorePage('la_esquina');

    expect(await screen.findByRole('button', { name: 'Ver pedido' })).toHaveTextContent(/^1Ver pedido/);
    fireEvent.click(within(catalogSection('Bebidas')).getByRole('button', { name: 'Agregar Limonada' }));
    expect(JSON.parse(sessionStorage.getItem(`alameda.order.v1.${BUSINESS_ID}`) ?? 'null')).toEqual({ limonada: 2 });
    expect(sessionStorage.getItem('alameda.order.v1.la_esquina')).toBeNull();
  });
});

// directory spec, "Store page address", scenario "Browser title"; add-store-page design D-23.
describe('StorePage browser title', () => {
  it('names the business while the page is shown, and gives the directory its title back after leaving', async () => {
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
    fetchCatalogMock.mockResolvedValue(storeCatalog);

    const { unmount } = renderStorePage();

    await screen.findByRole('heading', { level: 1, name: 'Panadería La Esquina' });
    expect(document.title).toBe('Panadería La Esquina · Directorio de Alameda del Río');
    unmount();
    expect(document.title).toBe(DIRECTORY_TITLE);
  });
});

// directory spec, "Store page address", scenarios "Opening from a tile", "Focus on arrival", and "Focus when the state
// changes"; add-store-page design D-5.
describe('StorePage scroll and focus', () => {
  const heading = { level: 1, name: 'Panadería La Esquina' } as const;

  /** A catalog request that answers when the test says so. */
  function deferredCatalog(): (catalog: Catalog) => void {
    let answer: (catalog: Catalog) => void = () => {};
    fetchCatalogMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    return (catalog) => answer(catalog);
  }

  it('scrolls the window to its top when it opens', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    fetchBusinessesMock.mockReturnValue(never());

    renderStorePage();

    await screen.findByText('Cargando…');
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  });

  it('opened from a tile, focuses "Cargando…" and then the business name', async () => {
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
    const answerCatalog = deferredCatalog();

    renderStorePage(BUSINESS_ID, { fromTile: true });

    expect(await screen.findByText('Cargando…')).toHaveFocus();
    await act(async () => answerCatalog(storeCatalog));
    expect(await screen.findByRole('heading', heading)).toHaveFocus();
  });

  it('opened from a tile, focuses the not-found message', async () => {
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);

    renderStorePage('abc', { fromTile: true });

    expect(await screen.findByText('No encontramos este negocio')).toHaveFocus();
  });

  it('opened from a tile, focuses the load error after "Cargando…", and "Cargando…" again from "Reintentar"', async () => {
    vi.useFakeTimers();
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
    fetchCatalogMock.mockRejectedValue(new Error('GET /catalog failed with status 500'));

    renderStorePage(BUSINESS_ID, { fromTile: true });
    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(screen.getByText('Cargando…')).toHaveFocus();
    await act(() => vi.advanceTimersByTimeAsync(2050));
    expect(screen.getByText(loadError)).toHaveFocus();

    const answerCatalog = deferredCatalog();
    const retryButton = screen.getByRole('button', { name: 'Reintentar' });
    retryButton.focus();
    fireEvent.click(retryButton);
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByText('Cargando…')).toHaveFocus();

    answerCatalog(storeCatalog);
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByRole('heading', heading)).toHaveFocus();
  });

  it('keeps focus where the person moved it when the page replaces "Cargando…"', async () => {
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
    const answerCatalog = deferredCatalog();
    renderStorePage(BUSINESS_ID, { fromTile: true });
    expect(await screen.findByText('Cargando…')).toHaveFocus();
    const backLink = screen.getByRole('link', { name: 'Volver al directorio' });
    backLink.focus();

    await act(async () => answerCatalog(storeCatalog));

    await screen.findByRole('heading', heading);
    expect(backLink).toHaveFocus();
  });

  it('opened directly, does not move focus on arrival', async () => {
    fetchBusinessesMock.mockReturnValue(never());

    renderStorePage();

    expect(await screen.findByText('Cargando…')).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });
});

/** Renders the page of a loaded business and catalog, and waits for its main heading. */
async function renderLoadedPage(
  business: Business = storeBusiness(),
  catalog: Catalog = storeCatalog,
  { adminMode = false }: { adminMode?: boolean } = {},
) {
  fetchBusinessesMock.mockResolvedValue([business]);
  fetchCatalogMock.mockResolvedValue(catalog);
  const result = renderStorePage(business.id, { adminMode });
  await screen.findByRole('heading', { level: 1, name: business.name });
  return result;
}

function headingTexts(level: number): (string | null)[] {
  return screen.getAllByRole('heading', { level }).map((heading) => heading.textContent);
}

/** The summary of the left column; the other copy, under the header on phones, is hidden by CSS (design D-14). */
function summary(): HTMLElement {
  const regions = screen.getAllByRole('region', { name: 'Información del negocio' });
  expect(regions).toHaveLength(2);
  return regions[0] as HTMLElement;
}

/** The `section` element of a catalog section, found by its heading. */
function catalogSection(name: string): HTMLElement {
  const section = screen.getByRole('heading', { level: 2, name }).closest('section');
  expect(section).not.toBeNull();
  return section as HTMLElement;
}

// The DOM queries normalize whitespace, the non-breaking space of prices included, so prices are written here with
// a plain space. `price.test.ts` checks the non-breaking space itself.

// directory spec, "Store page layout" and "Store page accessibility", scenario "Headings"; design D-14.
describe('StorePage layout', () => {
  it('has the business name as h1, each section as h2, and each part as h3, in the main landmark', async () => {
    await renderLoadedPage();

    expect(headingTexts(1)).toEqual(['Panadería La Esquina']);
    // The order column is headed by "Tu pedido"; the side panel's copy is in a closed dialog, out of the tree.
    expect(headingTexts(2)).toEqual(['Bebidas', 'Postres', 'Otros', 'Tu pedido']);
    expect(headingTexts(3)).toEqual(['Frías', 'Calientes']);
    expect(within(screen.getByRole('main')).getByRole('heading', { level: 2, name: 'Bebidas' })).toBeInTheDocument();
  });

  it('renders the summary twice, once per place, as a region named "Información del negocio"', async () => {
    await renderLoadedPage();

    expect(within(summary()).getByRole('button', { name: 'Información del negocio' })).toBeInTheDocument();
  });

  it.each([
    ['the page', () => renderLoadedPage()],
    [
      '"Cargando…"',
      async () => {
        fetchBusinessesMock.mockReturnValue(never());
        fetchCatalogMock.mockReturnValue(never());
        renderStorePage();
        await screen.findByText('Cargando…');
      },
    ],
  ])('has the router link "Volver al directorio" to / in the top bar, with %s', async (_state, render) => {
    await render();

    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'Volver al directorio' })).toHaveAttribute('href', '/');
  });
});

// directory spec, "Store page header" and "Store page catalog", scenario "Count and currency".
describe('StorePage header', () => {
  it('shows the line, the WhatsApp text, the counts, and the currency', async () => {
    await renderLoadedPage();

    expect(screen.getByText('Pedidos en línea')).toBeInTheDocument();
    expect(screen.getByText('Elige con calma, arma tu pedido y envíalo por WhatsApp.')).toBeInTheDocument();
    expect(screen.getByText('7 productos')).toBeInTheDocument();
    expect(screen.getByText('3 categorías')).toBeInTheDocument();
    expect(screen.getByText('Precios en pesos colombianos')).toBeInTheDocument();
  });

  it('says "1 producto" and leaves out the count of sections for a catalog of one section', async () => {
    await renderLoadedPage(storeBusiness(), { currency: 'EUR', products: [catalogProduct('cafe', 'Bebidas', 'Café')] });

    expect(screen.getByText('1 producto')).toBeInTheDocument();
    expect(screen.queryByText(/\d+ categorías/)).not.toBeInTheDocument();
    expect(screen.getByText('Precios en euros')).toBeInTheDocument();
  });

  it('leaves out the line and the WhatsApp text for a business without a valid number', async () => {
    await renderLoadedPage(storeBusiness({ whatsappNumber: null }));

    expect(screen.queryByText('Pedidos en línea')).not.toBeInTheDocument();
    expect(screen.queryByText('Elige con calma, arma tu pedido y envíalo por WhatsApp.')).not.toBeInTheDocument();
    expect(screen.getByText('7 productos')).toBeInTheDocument();
  });

  it('shows only the name for a business without products', async () => {
    await renderLoadedPage(storeBusiness(), { currency: null, products: [] });

    expect(screen.queryByText('Pedidos en línea')).not.toBeInTheDocument();
    expect(screen.queryByText('Elige con calma, arma tu pedido y envíalo por WhatsApp.')).not.toBeInTheDocument();
    expect(screen.queryByText(/productos?$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Precios en/)).not.toBeInTheDocument();
    // Scenario "No catalog" of "Store page states": the summary is still shown.
    expect(within(summary()).getByRole('button', { name: 'Información del negocio' })).toBeInTheDocument();
  });
});

// directory spec, "Store page business summary"; design D-16, D-18.
describe('StorePage business summary', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SATURDAY);
  });

  function stubDescriptionHeight(overflows: boolean) {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(60);
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(overflows ? 120 : 60);
  }

  it('shows the category and store type, the location, the hours of today, and the description', async () => {
    await renderLoadedPage();

    const region = summary();
    expect(region).toHaveTextContent('Panadería · En tienda');
    expect(region).toHaveTextContent('Torre 2, local 3');
    expect(region).toHaveTextContent('Hoy · 8:00 a. m. – 2:00 p. m.');
    expect(region).toHaveTextContent('Pan artesanal todos los días. Tortas por encargo.');
  });

  it('says "Solo domicilios" and "Hoy · Cerrado" for a delivery business closed today', async () => {
    await renderLoadedPage(
      storeBusiness({ hasPhysicalStore: false, openingHours: [{ dayOfWeek: 1, opens: '07:00', closes: '19:00' }] }),
    );

    expect(summary()).toHaveTextContent('Panadería · Solo domicilios');
    expect(summary()).toHaveTextContent('Hoy · Cerrado');
  });

  // directory spec, "Store open status", scenario "Status text". The fixture opens Monday 07:00–19:00 and Saturday
  // 08:00–14:00, and SATURDAY is Saturday 10:00 in Colombia.
  it('shows the status of the business above the hours of today', async () => {
    await renderLoadedPage();

    const status = within(summary()).getByText('Abierto · cierra a las 2:00 p. m.');
    const hours = within(summary()).getByText('Hoy · 8:00 a. m. – 2:00 p. m.');
    expect(status.compareDocumentPosition(hours) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("reads the status and the hours of today in Colombia's day, not in UTC's", async () => {
    // Saturday 21:00 in Colombia, already Sunday in UTC.
    vi.setSystemTime(new Date('2026-12-06T02:00:00Z'));
    await renderLoadedPage();

    expect(summary()).toHaveTextContent('Cerrado · abre el lunes a las 7:00 a. m.');
    expect(summary()).toHaveTextContent('Hoy · 8:00 a. m. – 2:00 p. m.');
  });

  // Scenario "No hours".
  it('shows no status for a business without hours', async () => {
    await renderLoadedPage(storeBusiness({ openingHours: [] }));

    expect(summary()).not.toHaveTextContent('Abierto');
    expect(summary()).not.toHaveTextContent('Cerrado');
  });

  // Scenario "Closed for the day by the admin" of "Store page business summary".
  it('shows "Cerrado hoy" and "Hoy · Cerrado" for a business closed today, also above the category list', async () => {
    await renderLoadedPage(storeBusiness({ closedOn: '2026-12-05' }));

    expect(summary()).toHaveTextContent('Cerrado hoy · abre el lunes a las 7:00 a. m.');
    expect(summary()).toHaveTextContent('Hoy · Cerrado');
    const [categoryList] = screen.getAllByRole('navigation', { name: 'Categorías del catálogo' });
    expect(categoryList).toHaveTextContent('Hoy · Cerrado');
  });

  it('ignores a closing of another day', async () => {
    await renderLoadedPage(storeBusiness({ closedOn: '2026-12-04' }));

    expect(summary()).toHaveTextContent('Abierto · cierra a las 2:00 p. m.');
    expect(summary()).toHaveTextContent('Hoy · 8:00 a. m. – 2:00 p. m.');
  });

  // Scenario "Look": the dot is hidden from assistive technology, and the text alone says the status.
  it('hides the dot from assistive technology', async () => {
    await renderLoadedPage();

    const line = within(summary()).getByText('Abierto · cierra a las 2:00 p. m.').closest('li');
    const dot = line?.querySelector('[aria-hidden="true"]');
    expect(dot).not.toBeNull();
    expect(dot).toHaveTextContent('');
    expect(line).toHaveTextContent(/^Abierto · cierra a las 2:00 p\. m\.$/);
  });

  // Scenario "Time passes".
  it('changes the status within one minute when the store closes', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    // Saturday 13:59:30 in Colombia.
    vi.setSystemTime(new Date('2026-12-05T18:59:30Z'));
    await renderLoadedPage();
    expect(summary()).toHaveTextContent('Abierto · cierra a las 2:00 p. m.');

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(summary()).toHaveTextContent('Cerrado · abre el lunes a las 7:00 a. m.');
    expect(summary()).toHaveTextContent('Hoy · 8:00 a. m. – 2:00 p. m.');
  });

  it('leaves out a missing description and missing hours', async () => {
    await renderLoadedPage(storeBusiness({ description: null, openingHours: [] }));

    expect(summary()).not.toHaveTextContent('Hoy');
    expect(summary()).not.toHaveTextContent('Pan artesanal');
    expect(within(summary()).queryByRole('button', { name: 'Más' })).not.toBeInTheDocument();
  });

  it('shows "Más" for a description that overflows three lines, which turns into "Menos"', async () => {
    stubDescriptionHeight(true);
    await renderLoadedPage();

    const more = within(summary()).getByRole('button', { name: 'Más' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);

    const less = within(summary()).getByRole('button', { name: 'Menos' });
    expect(less).toBe(more);
    expect(less).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows neither "Más" nor "Menos" for a description that fits', async () => {
    stubDescriptionHeight(false);
    await renderLoadedPage();

    expect(within(summary()).queryByRole('button', { name: 'Más' })).not.toBeInTheDocument();
  });
});

// directory spec, "Store page catalog" and "Store page prices"; the grouping itself is tested in catalogView.test.ts.
describe('StorePage catalog', () => {
  it('heads each section with its number, its name, and its count of catalog products', async () => {
    await renderLoadedPage();

    expect(within(catalogSection('Bebidas')).getByText('01')).toBeInTheDocument();
    expect(within(catalogSection('Bebidas')).getByText('4')).toBeInTheDocument();
    expect(within(catalogSection('Otros')).getByText('03')).toBeInTheDocument();
    expect(within(catalogSection('Otros')).getByText('2')).toBeInTheDocument();
  });

  it('shows the parts of a section with their products', async () => {
    await renderLoadedPage();

    const bebidas = catalogSection('Bebidas');
    expect(within(bebidas).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Frías',
      'Calientes',
    ]);
    expect(within(bebidas).getByText('Tinto')).toBeInTheDocument();
    expect(within(bebidas).getByText('Café de origen.')).toBeInTheDocument();
    expect(within(bebidas).getByText('$ 2.500')).toBeInTheDocument();
  });

  it('shows one product with a row and a price per size', async () => {
    await renderLoadedPage();

    expect(screen.getAllByText('Jugo natural')).toHaveLength(1);
    expect(screen.getByText('Lulo').closest('li')).toHaveTextContent('Lulo — $ 7.500');
    expect(screen.getByText('Mora').closest('li')).toHaveTextContent('Mora — $ 7.000');
  });

  it('shows the price, the price note, "Precio a consultar", or "Gratis"', async () => {
    await renderLoadedPage();

    expect(screen.getByText('Limonada').closest('li')).toHaveTextContent('$ 8.000');
    expect(screen.getByText('Torta del día').closest('li')).toHaveTextContent('Precio del día');
    expect(screen.getByText('Sopa del día').closest('li')).toHaveTextContent('Precio a consultar');
    expect(screen.getByText('Agua de la casa').closest('li')).toHaveTextContent('Gratis');
  });

  it('shows a product alone with its variant next to its name', async () => {
    await renderLoadedPage(storeBusiness(), {
      currency: 'COP',
      products: [catalogProduct('cafe', 'Bebidas', 'Café', { variant: 'Grande' }), catalogProduct('te', 'Bebidas', 'Té')],
    });

    expect(screen.getByText('Café').closest('li')).toHaveTextContent('Café · Grande');
  });
});

// directory spec, "Store page category bar"; design D-10, D-14. The bar itself is tested in CategoryBar.test.tsx.
describe('StorePage category bar', () => {
  /** The list of the left column; the row of tabs is the other copy, shown on phones (design D-14). */
  function categoryList(): HTMLElement {
    const navs = screen.getAllByRole('navigation', { name: 'Categorías del catálogo' });
    expect(navs).toHaveLength(2);
    return navs[0] as HTMLElement;
  }

  it('scrolls to the heading of the section of an item', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    await renderLoadedPage();

    fireEvent.click(within(categoryList()).getByRole('button', { name: 'Postres' }));

    const target = scrollIntoView.mock.contexts[0] as Element;
    expect(within(target as HTMLElement).getByRole('heading', { level: 2, name: 'Postres' })).toBeInTheDocument();
  });

  it('marks the last section whose heading has reached the bar, and follows the scroll', async () => {
    let readingSection = 'Postres';
    const tops: Record<string, number> = { Bebidas: -400 };
    // jsdom has no layout: each section heading reports a top above the bar up to `readingSection`, below after it.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const name = this.querySelector('h2')?.textContent ?? '';
      const order = ['Bebidas', 'Postres', 'Otros'];
      const top = order.indexOf(name) <= order.indexOf(readingSection) ? (tops[name] ?? 0) : 600;
      return { top } as DOMRect;
    });
    await renderLoadedPage();

    expect(within(categoryList()).getByRole('button', { name: 'Postres' })).toHaveAttribute('aria-current', 'true');

    readingSection = 'Otros';
    fireEvent.scroll(window);

    expect(within(categoryList()).getByRole('button', { name: 'Otros' })).toHaveAttribute('aria-current', 'true');
    expect(within(categoryList()).getByRole('button', { name: 'Postres' })).not.toHaveAttribute('aria-current');
  });
});

// directory spec, "Store page quantities" and "Store page order memory"; design D-20, D-24.
describe('StorePage quantities', () => {
  /** The catalog row of a product alone, found by its name inside its section. */
  function productRow(sectionName: string, productName: string): HTMLElement {
    const row = within(catalogSection(sectionName)).getByText(productName).closest('li');
    expect(row).not.toBeNull();
    return row as HTMLElement;
  }

  function savedOrder(): unknown {
    return JSON.parse(sessionStorage.getItem(`alameda.order.v1.${BUSINESS_ID}`) ?? 'null');
  }

  it('adds one unit with "+", which turns into "−", the units, and "+"', async () => {
    await renderLoadedPage();
    const row = productRow('Bebidas', 'Limonada');

    fireEvent.click(within(row).getByRole('button', { name: 'Agregar Limonada' }));

    expect(within(row).getByRole('button', { name: 'Quitar uno: Limonada' })).toBeInTheDocument();
    expect(within(row).getByText('1')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Agregar Limonada' })).toBeInTheDocument();
    expect(savedOrder()).toEqual({ limonada: 1 });
  });

  it('brings the round "+" back at 0, with keyboard focus on it', async () => {
    await renderLoadedPage();
    const row = productRow('Bebidas', 'Limonada');
    fireEvent.click(within(row).getByRole('button', { name: 'Agregar Limonada' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Agregar Limonada' }));
    expect(within(row).getByText('2')).toBeInTheDocument();

    const less = within(row).getByRole('button', { name: 'Quitar uno: Limonada' });
    less.focus();
    fireEvent.click(less);
    expect(within(row).getByText('1')).toBeInTheDocument();
    expect(less).toHaveFocus();
    fireEvent.click(less);

    expect(within(row).queryByRole('button', { name: 'Quitar uno: Limonada' })).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Agregar Limonada' })).toHaveFocus();
    expect(savedOrder()).toBeNull();
  });

  it('has one control per row of a product with sizes, and adds only that size', async () => {
    await renderLoadedPage();
    const bebidas = catalogSection('Bebidas');

    expect(within(bebidas).getByRole('button', { name: 'Agregar Jugo natural Lulo' })).toBeInTheDocument();
    fireEvent.click(within(bebidas).getByRole('button', { name: 'Agregar Jugo natural Mora' }));

    expect(savedOrder()).toEqual({ mora: 1 });
    expect(within(bebidas).getByRole('button', { name: 'Quitar uno: Jugo natural Mora' })).toBeInTheDocument();
    expect(within(bebidas).queryByRole('button', { name: 'Quitar uno: Jugo natural Lulo' })).not.toBeInTheDocument();
  });

  it('adds a product with no price like any other', async () => {
    await renderLoadedPage();

    fireEvent.click(within(productRow('Otros', 'Sopa del día')).getByRole('button', { name: 'Agregar Sopa del día' }));

    expect(savedOrder()).toEqual({ sopa: 1 });
  });

  it('shows no quantity control for a business without a valid WhatsApp number', async () => {
    await renderLoadedPage(storeBusiness({ whatsappNumber: null }));

    expect(screen.queryAllByRole('button', { name: /^Agregar / })).toEqual([]);
  });

  it('keeps the order after leaving the page and opening it again', async () => {
    const first = await renderLoadedPage();
    fireEvent.click(within(productRow('Bebidas', 'Limonada')).getByRole('button', { name: 'Agregar Limonada' }));
    first.unmount();

    await renderLoadedPage();

    const row = productRow('Bebidas', 'Limonada');
    expect(within(row).getByRole('button', { name: 'Quitar uno: Limonada' })).toBeInTheDocument();
    expect(within(row).getByText('1')).toBeInTheDocument();
  });
});

// directory spec, "Store page order panel", "Store page layout", and "Store page accessibility", scenario "Order
// changes"; design D-15, D-22, D-24. The panel itself is tested in OrderPanel.test.tsx.
describe('StorePage order', () => {
  function add(sectionName: string, productTitle: string) {
    fireEvent.click(within(catalogSection(sectionName)).getByRole('button', { name: `Agregar ${productTitle}` }));
  }

  function orderColumn(): HTMLElement {
    return screen.getByRole('region', { name: 'Tu pedido' });
  }

  function saveOrder(order: Record<string, number>) {
    sessionStorage.setItem(`alameda.order.v1.${BUSINESS_ID}`, JSON.stringify(order));
  }

  it('shows the order in the column, which follows the catalog', async () => {
    await renderLoadedPage();
    expect(within(orderColumn()).getByText('Aún no has elegido nada.')).toBeInTheDocument();

    add('Bebidas', 'Limonada');

    expect(within(orderColumn()).getByRole('button', { name: 'Eliminar Limonada del pedido' })).toBeInTheDocument();
  });

  it('shows the bar at the bottom only with units, with the count, "Ver pedido", and the total', async () => {
    await renderLoadedPage();
    expect(screen.queryByRole('button', { name: 'Ver pedido' })).not.toBeInTheDocument();

    add('Bebidas', 'Limonada');
    add('Otros', 'Sopa del día');

    const bar = screen.getByRole('button', { name: 'Ver pedido' });
    expect(bar).toHaveTextContent('2Ver pedido$ 8.000+ lo que falta consultar');
    // The accessible description keeps the non-breaking space of the price.
    expect(bar).toHaveAccessibleDescription('Tu pedido: 2 productos, $ 8.000 + lo que falta consultar');
  });

  it('opens the side panel from "Ver pedido", and "Cerrar pedido" gives focus back to "Ver pedido"', async () => {
    saveOrder({ limonada: 1 });
    await renderLoadedPage();
    expect(document.documentElement).not.toHaveClass('overflow-hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Ver pedido' }));

    const drawer = screen.getByRole('dialog', { name: 'Tu pedido' });
    expect(drawer).toHaveAttribute('open');
    expect(document.documentElement).toHaveClass('overflow-hidden');
    expect(within(drawer).getByRole('button', { name: 'Eliminar Limonada del pedido' })).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Cerrar pedido' }));

    expect(drawer).not.toHaveAttribute('open');
    expect(document.documentElement).not.toHaveClass('overflow-hidden');
    expect(screen.getByRole('button', { name: 'Ver pedido' })).toHaveFocus();
  });

  it('closes the side panel on a tap outside it', async () => {
    saveOrder({ limonada: 1 });
    await renderLoadedPage();
    fireEvent.click(screen.getByRole('button', { name: 'Ver pedido' }));
    const drawer = screen.getByRole('dialog', { name: 'Tu pedido' });

    fireEvent.click(drawer);

    expect(drawer).not.toHaveAttribute('open');
  });

  it('gives focus to the business name when the side panel closes on an empty order', async () => {
    saveOrder({ limonada: 1 });
    await renderLoadedPage();
    fireEvent.click(screen.getByRole('button', { name: 'Ver pedido' }));
    const drawer = screen.getByRole('dialog', { name: 'Tu pedido' });

    fireEvent.click(within(drawer).getByRole('button', { name: 'Vaciar' }));
    expect(screen.queryByRole('button', { name: 'Ver pedido' })).not.toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Cerrar pedido' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Panadería La Esquina' })).toHaveFocus();
  });

  it('announces each change of the order through a status message', async () => {
    await renderLoadedPage();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(/^$/);

    add('Bebidas', 'Limonada');
    add('Bebidas', 'Limonada');
    expect(status).toHaveTextContent('Tu pedido: 2 productos, $ 16.000');

    add('Otros', 'Sopa del día');
    expect(status).toHaveTextContent('Tu pedido: 3 productos, $ 16.000 + lo que falta consultar');

    fireEvent.click(within(orderColumn()).getByRole('button', { name: 'Vaciar' }));
    expect(status).toHaveTextContent('Aún no has elegido nada.');
  });

  it('does not move focus into the panel for a change made from the catalog', async () => {
    saveOrder({ limonada: 1, tinto: 1 });
    await renderLoadedPage();
    const less = within(catalogSection('Bebidas')).getByRole('button', { name: 'Quitar uno: Limonada' });
    less.focus();

    fireEvent.click(less);

    expect(within(catalogSection('Bebidas')).getByRole('button', { name: 'Agregar Limonada' })).toHaveFocus();
  });

  it('shows no order column, bar, side panel, or status for a business without a valid WhatsApp number', async () => {
    saveOrder({ limonada: 1 });
    await renderLoadedPage(storeBusiness({ whatsappNumber: null }));

    expect(screen.queryByRole('region', { name: 'Tu pedido' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver pedido' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Tu pedido', hidden: true })).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

// directory spec, "Store page while closed"; add-store-open-status design D-8. The fixture opens Saturday 08:00–14:00.
describe('StorePage while closed', () => {
  const SEND = 'Enviar pedido por WhatsApp';
  const CLOSED_NOTICE = 'La tienda está cerrada. Podrás enviar tu pedido cuando abra.';

  function addButton(sectionName: string, productTitle: string): HTMLElement {
    return within(catalogSection(sectionName)).getByRole('button', { name: `Agregar ${productTitle}` });
  }

  function orderColumn(): HTMLElement {
    return screen.getByRole('region', { name: 'Tu pedido' });
  }

  function saveOrder(order: Record<string, number>) {
    sessionStorage.setItem(`alameda.order.v1.${BUSINESS_ID}`, JSON.stringify(order));
  }

  /** Starts the page at `instant` with the clock's interval faked, so a test can move the time. */
  async function renderAt(instant: string, business: Business = storeBusiness()) {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(instant));
    await renderLoadedPage(business);
  }

  function passMinute() {
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
  }

  // Scenario "Adding".
  it('disables every "+" of the catalog, which keeps its name and adds nothing', async () => {
    await renderLoadedPage(storeBusiness({ closedOn: '2026-12-05' }));

    for (const [section, product] of [
      ['Bebidas', 'Limonada'],
      ['Postres', 'Torta del día'],
      ['Otros', 'Sopa del día'],
    ] as const) {
      const add = addButton(section, product);
      expect(add).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(add);
    }

    expect(within(orderColumn()).getByText('Aún no has elegido nada.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver pedido' })).not.toBeInTheDocument();
  });

  // Scenarios "An order already built" and "Sending".
  it('keeps an order of two lines, whose "−", remove, and "Vaciar" work, and disables sending under the notice', async () => {
    saveOrder({ limonada: 2, tinto: 1 });
    await renderLoadedPage(storeBusiness({ closedOn: '2026-12-05' }));
    const column = orderColumn();

    expect(within(column).getAllByRole('listitem')).toHaveLength(2);
    expect(within(column).queryByRole('link', { name: SEND })).not.toBeInTheDocument();
    const send = within(column).getByRole('button', { name: SEND });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(within(column).getByText(CLOSED_NOTICE)).toBeInTheDocument();
    fireEvent.click(send);

    const add = within(column).getByRole('button', { name: 'Agregar Limonada' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(add);
    expect(within(column).getAllByRole('listitem')[0]).toHaveTextContent('$ 16.000');

    fireEvent.click(within(column).getByRole('button', { name: 'Quitar uno: Limonada' }));
    expect(within(column).getAllByRole('listitem')[0]).toHaveTextContent('$ 8.000');
    fireEvent.click(within(column).getByRole('button', { name: 'Eliminar Tinto del pedido' }));
    expect(within(column).getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(within(column).getByRole('button', { name: 'Vaciar' }));
    expect(within(column).getByText('Aún no has elegido nada.')).toBeInTheDocument();
  });

  it('still opens the side panel from the bar at the bottom, with the notice', async () => {
    saveOrder({ limonada: 1 });
    await renderLoadedPage(storeBusiness({ closedOn: '2026-12-05' }));

    fireEvent.click(screen.getByRole('button', { name: 'Ver pedido' }));

    const drawer = screen.getByRole('dialog', { name: 'Tu pedido' });
    expect(within(drawer).getByText(CLOSED_NOTICE)).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: SEND })).toHaveAttribute('aria-disabled', 'true');
  });

  // Scenario "Time passes" of "Store open status", with the order already built.
  it('keeps the order and the focus of a "+" when the store closes while the page is shown', async () => {
    saveOrder({ limonada: 1 });
    // Saturday 13:59:30 in Colombia.
    await renderAt('2026-12-05T18:59:30Z');
    const add = addButton('Bebidas', 'Limonada');
    add.focus();
    expect(add).not.toHaveAttribute('aria-disabled');

    passMinute();

    expect(add).toHaveFocus();
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(within(orderColumn()).getAllByRole('listitem')).toHaveLength(1);
    expect(within(orderColumn()).getByText(CLOSED_NOTICE)).toBeInTheDocument();
  });

  // Scenario "Opening again".
  it('enables every "+" and sending again within one minute of opening, and removes the notice', async () => {
    saveOrder({ limonada: 1 });
    // Saturday 07:59:30 in Colombia.
    await renderAt('2026-12-05T12:59:30Z');
    expect(addButton('Bebidas', 'Limonada')).toHaveAttribute('aria-disabled', 'true');

    passMinute();

    expect(addButton('Bebidas', 'Limonada')).not.toHaveAttribute('aria-disabled');
    fireEvent.click(addButton('Bebidas', 'Tinto'));
    expect(within(orderColumn()).getAllByRole('listitem')).toHaveLength(2);
    expect(within(orderColumn()).getByRole('link', { name: SEND })).toBeInTheDocument();
    expect(screen.queryByText(CLOSED_NOTICE)).not.toBeInTheDocument();
  });

  // Scenario "No hours" of "Store open status".
  it('lets a business without hours take orders as before', async () => {
    // Sunday, when the fixture's hours would be closed.
    await renderAt('2026-12-06T15:00:00Z', storeBusiness({ openingHours: [] }));

    fireEvent.click(addButton('Bebidas', 'Limonada'));

    expect(addButton('Bebidas', 'Limonada')).not.toHaveAttribute('aria-disabled');
    expect(within(orderColumn()).getByRole('link', { name: SEND })).toBeInTheDocument();
    expect(screen.queryByText(CLOSED_NOTICE)).not.toBeInTheDocument();
  });
});

// business-editing spec, "Admin mode", scenarios "A visitor" and "A store page in admin mode"; directory spec, "Store
// page information dialog", scenario "After saving".
describe('StorePage in admin mode', () => {
  /** Opens "Información del negocio" from the left column. */
  function openInfoDialog(): HTMLElement {
    fireEvent.click(within(summary()).getByRole('button', { name: 'Información del negocio' }));
    return screen.getByRole('dialog', { name: 'Panadería La Esquina' });
  }

  // business-editing spec, "Admin mode", scenario "Entering the key"; add-product-photos design D-27: the key dialog
  // is held by the page, so the information dialog and the photo control share it.
  it('asks for the key of "Editar con IA" through the dialog held by the page, over the information dialog', async () => {
    await renderLoadedPage(storeBusiness(), storeCatalog, { adminMode: true });
    const dialog = openInfoDialog();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Editar con IA' }));

    const keyDialog = screen.getByRole('dialog', { name: 'Clave de administrador' });
    expect(dialog).not.toContainElement(keyDialog);
    fireEvent.change(within(keyDialog).getByLabelText('Clave de administrador'), { target: { value: 'the-key' } });
    fireEvent.click(within(keyDialog).getByRole('button', { name: 'Continuar' }));
    expect(screen.queryByRole('dialog', { name: 'Clave de administrador' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: '¿Qué cambia en el horario?' })).toBeInTheDocument();
  });

  it('shows the new hours of today in the summary and over the category list after a save', async () => {
    setAdminKey('the-key');
    await renderLoadedPage(storeBusiness(), storeCatalog, { adminMode: true });
    expect(summary()).toHaveTextContent('Hoy · 8:00 a. m. – 2:00 p. m.');
    const openingHours = [{ dayOfWeek: 6, opens: '08:00', closes: '12:00' }];
    vi.mocked(interpretOpeningHours).mockResolvedValue({ understood: true, openingHours });
    vi.mocked(saveOpeningHours).mockResolvedValue(openingHours);

    const dialog = openInfoDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Editar con IA' }));
    const textBox = within(dialog).getByRole('textbox', { name: '¿Qué cambia en el horario?' });
    fireEvent.change(textBox, { target: { value: 'solo los sábados de 8 a 12' } });
    fireEvent.keyDown(textBox, { key: 'Enter' });
    const save = await within(dialog).findByRole('button', { name: 'Guardar' });
    fetchBusinessesMock.mockResolvedValue([storeBusiness({ openingHours })]);
    fireEvent.click(save);
    await within(dialog).findByText('Horario actualizado');

    expect(summary()).toHaveTextContent('Hoy · 8:00 a. m. – 12:00 p. m.');
    const [categoryList] = screen.getAllByRole('navigation', { name: 'Categorías del catálogo', hidden: true });
    expect(categoryList).toHaveTextContent('Hoy · 8:00 a. m. – 12:00 p. m.');
  });

  // business-editing spec, "Closed today control", scenarios "Closing" and "Reopening".
  it('shows the store closed today once the switch is turned off, and its hours again once it is turned on', async () => {
    setAdminKey('the-key');
    await renderLoadedPage(storeBusiness(), storeCatalog, { adminMode: true });
    const dialog = openInfoDialog();
    const toggle = within(dialog).getByRole('switch', { name: 'Recibir pedidos hoy' });

    vi.mocked(saveClosedToday).mockResolvedValue('2026-12-05');
    fetchBusinessesMock.mockResolvedValue([storeBusiness({ closedOn: '2026-12-05' })]);
    fireEvent.click(toggle);
    await within(dialog).findByText('Estado actualizado');

    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(summary()).toHaveTextContent('Cerrado hoy · abre el lunes a las 7:00 a. m.');
    expect(summary()).toHaveTextContent('Hoy · Cerrado');
    expect(within(dialog).getByText('Hoy · Cerrado')).toBeInTheDocument();

    vi.mocked(saveClosedToday).mockResolvedValue(null);
    fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
    fireEvent.click(toggle);
    await waitFor(() => expect(summary()).toHaveTextContent('Abierto · cierra a las 2:00 p. m.'));

    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(summary()).toHaveTextContent('Hoy · 8:00 a. m. – 2:00 p. m.');
  });

  it.each([
    ['in admin mode, outside the information dialog', true],
    ['outside admin mode', false],
  ])('shows no editing control %s', async (_case, adminMode) => {
    await renderLoadedPage(storeBusiness(), storeCatalog, { adminMode });
    const adminTexts = /Editar con IA|Clave de administrador|Sin horario registrado|Recibir pedidos hoy/;

    const openTexts = () =>
      screen.queryAllByText(adminTexts).filter((element) => element.closest('dialog:not([open])') === null);
    expect(openTexts()).toEqual([]);

    if (!adminMode) {
      openInfoDialog();
      expect(openTexts()).toEqual([]);
    }
  });
});

// business-editing spec, "Product photo control" and "Admin mode"; directory spec, "Store page product photos",
// scenario "Admin mode"; add-product-photos design D-24.
describe('StorePage photo control', () => {
  const pickers = () => screen.queryAllByRole('button', { name: /^(Agregar|Cambiar) foto de / });

  it('has no picker outside admin mode, also where the site accepts photos', async () => {
    vi.stubEnv('VITE_PHOTO_UPLOADS', 'on');
    await renderLoadedPage(storeBusiness(), {
      ...storeCatalog,
      products: storeCatalog.products.map((product, index) =>
        index === 0 ? { ...product, photo: `${'a'.repeat(64)}.jpg` } : product,
      ),
    });

    expect(pickers()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Ver foto de Limonada' })).toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it('has no picker and no square in admin mode where the site does not accept photos, as in prod', async () => {
    await renderLoadedPage(storeBusiness(), storeCatalog, { adminMode: true });

    expect(pickers()).toHaveLength(0);
    expect(within(catalogSection('Bebidas')).queryByText('L')).not.toBeInTheDocument();
  });

  it('gives every product a square that picks its photo in admin mode, in a catalog without photos', async () => {
    vi.stubEnv('VITE_PHOTO_UPLOADS', 'on');
    await renderLoadedPage(storeBusiness(), storeCatalog, { adminMode: true });

    expect(pickers().map((picker) => picker.getAttribute('aria-label'))).toEqual([
      'Agregar foto de Limonada',
      'Agregar foto de Jugo natural',
      'Agregar foto de Tinto',
      'Agregar foto de Torta del día',
      'Agregar foto de Sopa del día',
      'Agregar foto de Agua de la casa',
    ]);
    vi.unstubAllEnvs();
  });
});
