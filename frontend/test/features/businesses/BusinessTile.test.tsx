import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AssistantProduct } from '../../../src/api/assistant.ts';
import type { Business } from '../../../src/api/businesses.ts';
import { BusinessTile } from '../../../src/features/businesses/BusinessTile.tsx';
import type { OpenStatus } from '../../../src/features/store/openStatus.ts';
import { isFromDirectory } from '../../../src/navigation.ts';
import { renderWithRouter } from '../../renderWithRouter.tsx';

// Replaces BusinessCard.test.tsx (spec 003 completion criterion 2) and keeps its rules.
const greeting = encodeURIComponent('Hola, te encontré en el directorio de Alameda del Río');

const bakery: Business = {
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
};

const desserts: Business = {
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
};

describe('BusinessTile', () => {
  it('shows the name as an h3, the category, and the location summary', () => {
    render(<BusinessTile business={bakery} onOpen={() => {}} />);

    expect(screen.getByRole('heading', { level: 3, name: 'Panadería La Esquina' })).toBeInTheDocument();
    expect(screen.getByText('Bakery')).toBeInTheDocument();
    expect(screen.getByText('Centro Comercial Plaza, local 12')).toBeInTheDocument();
  });

  it('shows "En tienda" for a business with a physical store', () => {
    render(<BusinessTile business={bakery} onOpen={() => {}} />);

    expect(screen.getByText('En tienda')).toBeInTheDocument();
    expect(screen.queryByText('Solo domicilios')).not.toBeInTheDocument();
  });

  it('shows "Solo domicilios" for a delivery-only business', () => {
    render(<BusinessTile business={desserts} onOpen={() => {}} />);

    expect(screen.getByText('Solo domicilios')).toBeInTheDocument();
    expect(screen.queryByText('En tienda')).not.toBeInTheDocument();
  });

  it('shows a WhatsApp link with the right URL and accessible name when the number exists', () => {
    render(<BusinessTile business={bakery} onOpen={() => {}} />);

    const link = screen.getByRole('link', { name: 'Contactar a Panadería La Esquina por WhatsApp' });
    expect(link).toHaveAttribute('href', `https://wa.me/573001234567?text=${greeting}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('shows no WhatsApp link or text when the number is null, and still renders the rest of the tile', () => {
    render(<BusinessTile business={desserts} onOpen={() => {}} />);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByText(/whatsapp/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Dulces de Ana' })).toBeInTheDocument();
    expect(screen.getByText('Desserts')).toBeInTheDocument();
    expect(screen.getByText('Alameda del Río, home delivery')).toBeInTheDocument();
    expect(screen.getByText('Solo domicilios')).toBeInTheDocument();
  });

  it('renders no other business fields', () => {
    const { container } = render(<BusinessTile business={bakery} onOpen={() => {}} />);

    // AC-5.8: the tile text is exactly these values; the id and the raw number never appear.
    expect(container.textContent).toBe(
      ['En tienda', 'Panadería La Esquina', 'Bakery', ' · ', 'Centro Comercial Plaza, local 12'].join(''),
    );
  });

  it('calls onOpen with the "Ver detalles" button when it is activated', () => {
    const onOpen = vi.fn();
    render(<BusinessTile business={bakery} onOpen={onOpen} />);

    const button = screen.getByRole('button', { name: 'Ver detalles de Panadería La Esquina' });
    fireEvent.click(button);

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(button);
  });

  it('does not call onOpen when the WhatsApp link is clicked', () => {
    const onOpen = vi.fn();
    render(<BusinessTile business={bakery} onOpen={onOpen} />);

    const link = screen.getByRole('link');
    // jsdom cannot navigate, so the test stops the link's default action.
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);

    expect(onOpen).not.toHaveBeenCalled();
  });
});

const catalogBakery: Business = { ...bakery, hasCatalog: true };
const catalogLinkName = 'Ver catálogo de Panadería La Esquina';

/** Stops jsdom's own navigation for a click the router leaves to the browser, after React has seen the click. */
function preventBrowserNavigation(): () => void {
  const prevent = (event: Event) => event.preventDefault();
  document.addEventListener('click', prevent);
  return () => document.removeEventListener('click', prevent);
}

// directory spec, "Business tile", scenarios "Opening the store page", "A tile is a link to its store page", "Catalog
// label", "Admin mode", and "Keyboard"; add-store-page design D-6.
describe('BusinessTile of a business with a catalog', () => {
  it('is a link to its store page named "Ver catálogo de {nombre}", with the label "Catálogo"', async () => {
    renderWithRouter(<BusinessTile business={catalogBakery} onOpen={() => {}} />);

    const link = await screen.findByRole('link', { name: catalogLinkName });
    expect(link).toHaveAttribute('href', `/store/${bakery.id}`);
    expect(screen.getByText('Catálogo')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver detalles de Panadería La Esquina' })).not.toBeInTheDocument();
  });

  it('adds only the label to the attributes of the tile', async () => {
    const { container } = renderWithRouter(<BusinessTile business={catalogBakery} onOpen={() => {}} />);

    await screen.findByRole('link', { name: catalogLinkName });
    expect(container.textContent).toBe(
      ['En tienda', 'Catálogo', 'Panadería La Esquina', 'Bakery', ' · ', 'Centro Comercial Plaza, local 12'].join(''),
    );
  });

  it('opens its store page from the directory on a plain click, and calls onOpen with the link', async () => {
    const onOpen = vi.fn();
    const { router } = renderWithRouter(<BusinessTile business={catalogBakery} onOpen={onOpen} />);

    const link = await screen.findByRole('link', { name: catalogLinkName });
    fireEvent.click(link);

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(link);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/store/${bakery.id}`));
    expect(isFromDirectory(router.state.location.state)).toBe(true);
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Shift', { shiftKey: true }],
  ])('leaves a click with %s to the browser and does not call onOpen', async (_key, modifier) => {
    const onOpen = vi.fn();
    const { router } = renderWithRouter(<BusinessTile business={catalogBakery} onOpen={onOpen} />);
    const link = await screen.findByRole('link', { name: catalogLinkName });

    const stopPreventing = preventBrowserNavigation();
    fireEvent.click(link, modifier);
    await act(async () => {});
    stopPreventing();

    expect(onOpen).not.toHaveBeenCalled();
    expect(router.history.location.pathname).toBe('/');
  });

  it('does not open the store page from the WhatsApp link', async () => {
    const onOpen = vi.fn();
    const { router } = renderWithRouter(<BusinessTile business={catalogBakery} onOpen={onOpen} />);
    const link = await screen.findByRole('link', { name: 'Contactar a Panadería La Esquina por WhatsApp' });

    const stopPreventing = preventBrowserNavigation();
    fireEvent.click(link);
    await act(async () => {});
    stopPreventing();

    expect(onOpen).not.toHaveBeenCalled();
    expect(router.history.location.pathname).toBe('/');
  });

  it('is a link to its store page in admin mode too, which keeps ?admin, and still shows the label', async () => {
    const onOpen = vi.fn();
    const { router } = renderWithRouter(<BusinessTile business={catalogBakery} adminMode onOpen={onOpen} />, {
      path: '/?admin',
    });

    const link = await screen.findByRole('link', { name: catalogLinkName });
    expect(link).toHaveAttribute('href', `/store/${bakery.id}?admin`);
    expect(screen.getByText('Catálogo')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver detalles de Panadería La Esquina' })).not.toBeInTheDocument();

    fireEvent.click(link);

    expect(onOpen).toHaveBeenCalledWith(link);
    await waitFor(() => expect(router.state.location.href).toBe(`/store/${bakery.id}?admin`));
    expect(isFromDirectory(router.state.location.state)).toBe(true);
  });

  // directory spec, "Business tile" and "Store page address": the store address is the one with the name when the
  // business has one (add-store-slugs design D-6).
  describe('with a store name', () => {
    const namedBakery: Business = { ...catalogBakery, storeName: 'la_esquina' };

    it('links to /store/{name}', async () => {
      renderWithRouter(<BusinessTile business={namedBakery} onOpen={() => {}} />);

      expect(await screen.findByRole('link', { name: catalogLinkName })).toHaveAttribute('href', '/store/la_esquina');
    });

    it('links to /store/{name}?admin in admin mode', async () => {
      renderWithRouter(<BusinessTile business={namedBakery} adminMode onOpen={() => {}} />, { path: '/?admin' });

      expect(await screen.findByRole('link', { name: catalogLinkName })).toHaveAttribute(
        'href',
        '/store/la_esquina?admin',
      );
    });

    it('opens /store/{name} from the directory on a plain click', async () => {
      const { router } = renderWithRouter(<BusinessTile business={namedBakery} onOpen={() => {}} />);

      fireEvent.click(await screen.findByRole('link', { name: catalogLinkName }));

      await waitFor(() => expect(router.state.location.pathname).toBe('/store/la_esquina'));
      expect(isFromDirectory(router.state.location.state)).toBe(true);
    });
  });

  it('keeps the "Ver detalles" button in admin mode for a business without a catalog', async () => {
    renderWithRouter(<BusinessTile business={bakery} adminMode onOpen={() => {}} />, { path: '/?admin' });

    expect(await screen.findByRole('button', { name: 'Ver detalles de Panadería La Esquina' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: catalogLinkName })).not.toBeInTheDocument();
  });

  it('is unchanged for a business without a catalog: the "Ver detalles" button and no label', async () => {
    renderWithRouter(<BusinessTile business={bakery} onOpen={() => {}} />);

    expect(await screen.findByRole('button', { name: 'Ver detalles de Panadería La Esquina' })).toBeInTheDocument();
    expect(screen.queryByText('Catálogo')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: catalogLinkName })).not.toBeInTheDocument();
  });
});

// directory spec, "Business tile", scenario "Open status", and "Store open status", scenarios "Look" and "Only catalog
// tiles"; add-store-open-status design D-10.
describe('BusinessTile open status', () => {
  const open: OpenStatus = { kind: 'open', closesAt: '14:00' };
  const closed: OpenStatus = { kind: 'closed', nextOpening: { day: 'tomorrow', time: '08:00' } };
  const closedToday: OpenStatus = { kind: 'closedToday', nextOpening: { day: 1, time: '08:00' } };

  /** The "Catálogo" pill, where the status sits. */
  function catalogPill(): HTMLElement {
    const pill = screen.getByText('Catálogo').parentElement;
    expect(pill).not.toBeNull();
    return pill as HTMLElement;
  }

  it.each<[string, OpenStatus, string]>([
    ['an open store', open, 'Abierto'],
    ['a closed store', closed, 'Cerrado'],
    ['a store closed today', closedToday, 'Cerrado'],
  ])('shows the status word of %s inside the "Catálogo" pill', async (_case, status, word) => {
    renderWithRouter(<BusinessTile business={catalogBakery} openStatus={status} onOpen={() => {}} />);

    await screen.findByRole('link', { name: catalogLinkName });
    expect(catalogPill()).toHaveTextContent(`Catálogo${word}`);
  });

  it('shows no status when the status is none', async () => {
    renderWithRouter(<BusinessTile business={catalogBakery} openStatus={{ kind: 'none' }} onOpen={() => {}} />);

    await screen.findByRole('link', { name: catalogLinkName });
    expect(catalogPill()).toHaveTextContent(/^Catálogo$/);
  });

  // Replaces "never shows a status on a tile without a catalog": the revised spec shows it on every tile (directory
  // spec, "Business tile", scenario "Open status"; add-store-open-status design D-12).
  it.each<[string, OpenStatus, string]>([
    ['an open business', open, 'Abierto'],
    ['a closed business', closed, 'Cerrado'],
    ['a business closed today', closedToday, 'Cerrado'],
  ])('shows the status word of %s in a pill of its own on a tile without a catalog', (_case, status, word) => {
    render(<BusinessTile business={bakery} openStatus={status} onOpen={() => {}} />);

    const pill = screen.getByText(word).parentElement as HTMLElement;
    expect(pill).toHaveTextContent(new RegExp(`^${word}$`));
    expect(screen.queryByText('Catálogo')).not.toBeInTheDocument();
  });

  it('gives the status pill of a tile without a catalog the look and place of the "Catálogo" pill', async () => {
    const { unmount } = render(<BusinessTile business={bakery} openStatus={open} onOpen={() => {}} />);
    const statusPillClassName = (screen.getByText('Abierto').parentElement as HTMLElement).className;
    unmount();

    renderWithRouter(<BusinessTile business={catalogBakery} openStatus={open} onOpen={() => {}} />);
    await screen.findByRole('link', { name: catalogLinkName });

    expect(statusPillClassName).toBe(catalogPill().className);
  });

  it('shows no pill on a tile without a catalog when the status is none', () => {
    render(<BusinessTile business={bakery} openStatus={{ kind: 'none' }} onOpen={() => {}} />);

    expect(screen.queryByText(/^(Abierto|Cerrado)$/)).not.toBeInTheDocument();
    expect(screen.queryByText('Catálogo')).not.toBeInTheDocument();
  });

  it('still opens the dialog from a tile without a catalog that shows a status, in admin mode too', () => {
    const onOpen = vi.fn();
    render(<BusinessTile business={bakery} adminMode openStatus={closed} onOpen={onOpen} />);

    expect(screen.getByText('Cerrado')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles de Panadería La Esquina' }));

    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('hides the dot of a tile without a catalog from assistive technology', () => {
    render(<BusinessTile business={bakery} openStatus={open} onOpen={() => {}} />);

    const hidden = (screen.getByText('Abierto').parentElement as HTMLElement).querySelectorAll('[aria-hidden="true"]');
    expect(hidden).toHaveLength(1);
    expect(hidden[0]).toHaveTextContent('');
  });

  it('still links a closed tile to its store page', async () => {
    renderWithRouter(<BusinessTile business={catalogBakery} openStatus={closed} onOpen={() => {}} />);

    expect(await screen.findByRole('link', { name: catalogLinkName })).toHaveAttribute('href', `/store/${bakery.id}`);
  });

  it('shows the status in admin mode too', async () => {
    renderWithRouter(<BusinessTile business={catalogBakery} adminMode openStatus={open} onOpen={() => {}} />);

    await screen.findByRole('link', { name: catalogLinkName });
    expect(catalogPill()).toHaveTextContent('CatálogoAbierto');
  });

  it('hides the dot and the separator from assistive technology', async () => {
    renderWithRouter(<BusinessTile business={catalogBakery} openStatus={open} onOpen={() => {}} />);

    await screen.findByRole('link', { name: catalogLinkName });
    const hidden = catalogPill().querySelectorAll('[aria-hidden="true"]');
    expect(hidden.length).toBeGreaterThanOrEqual(2);
    hidden.forEach((element) => expect(element).toHaveTextContent(''));
  });
});

// directory spec, "Business tile", scenario "Cited product".
describe('BusinessTile: cited product', () => {
  const NBSP = '\u00a0';

  function tile(changes: Partial<AssistantProduct> = {}) {
    const product: AssistantProduct = {
      id: 'hawaiana',
      name: 'Pizza hawaiana',
      variant: null,
      price: 28000,
      priceNote: null,
      currency: 'COP',
      ...changes,
    };
    return <BusinessTile business={bakery} citedProduct={product} onOpen={() => {}} />;
  }

  it.each<[string, Partial<AssistantProduct>, string]>([
    ['a price in pesos', {}, `Pizza hawaiana · $${NBSP}28.000`],
    ['a price in euros', { price: 12.5, currency: 'EUR' }, `Pizza hawaiana · 12,50${NBSP}€`],
    ['a variant', { variant: 'Familiar' }, `Pizza hawaiana Familiar · $${NBSP}28.000`],
    ['a price of 0', { price: 0 }, 'Pizza hawaiana · Gratis'],
    ['a price note', { price: null, priceNote: 'Según el peso' }, 'Pizza hawaiana · Según el peso'],
    ['no price', { price: null }, 'Pizza hawaiana · Precio a consultar'],
  ])('shows the product with %s', (_case, changes, line) => {
    render(tile(changes));

    expect(screen.getByText(/^Pizza hawaiana/).textContent).toBe(line);
  });

  it('keeps the accessible names of the tile', () => {
    render(tile());

    expect(screen.getByRole('button', { name: 'Ver detalles de Panadería La Esquina' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Panadería La Esquina' })).toBeInTheDocument();
  });
});
