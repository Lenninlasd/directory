import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses, type Business } from '../../../src/api/businesses.ts';
import { CatalogNotFoundError, fetchCatalog, type Catalog } from '../../../src/api/catalog.ts';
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

const fetchBusinessesMock = vi.mocked(fetchBusinesses);
const fetchCatalogMock = vi.mocked(fetchCatalog);

const DIRECTORY_TITLE = 'Directorio de Alameda del Río';
const loadError = 'No pudimos cargar el catálogo. Inténtalo de nuevo.';

function never<T>(): Promise<T> {
  return new Promise<T>(() => {});
}

beforeEach(() => {
  document.title = DIRECTORY_TITLE;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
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

    it('shows at once for an id that is not a UUID, which is never sent to the catalog API', async () => {
      fetchBusinessesMock.mockReturnValue(never());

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

/** Renders the page of a loaded business and catalog, and waits for its main heading. */
async function renderLoadedPage(business: Business = storeBusiness(), catalog: Catalog = storeCatalog) {
  fetchBusinessesMock.mockResolvedValue([business]);
  fetchCatalogMock.mockResolvedValue(catalog);
  const result = renderStorePage(business.id);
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
    expect(headingTexts(2)).toEqual(['Bebidas', 'Postres', 'Otros']);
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
