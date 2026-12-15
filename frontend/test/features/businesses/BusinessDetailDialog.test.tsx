import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses, type Business } from '../../../src/api/businesses.ts';
import { Directory } from '../../../src/features/businesses/Directory.tsx';
import { setAdminKey } from '../../../src/features/businesses/adminKey.ts';
import { createQueryClient } from '../../../src/queryClient.ts';
import { stubVisualViewport } from '../../fakeVisualViewport.ts';

// Spec 003 FR-8, through the Directory that owns the dialog. Uses the test/setup.ts stand-ins for
// showModal() and close() (plan R-1); Escape and the focus trap are native and checked by hand.
vi.mock('../../../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
vi.mock('../../../src/api/assistant.ts', () => ({ streamAssistant: vi.fn() }));

const fetchBusinessesMock = vi.mocked(fetchBusinesses);

const greeting = encodeURIComponent('Hola, te encontré en el directorio de Alameda del Río');

const cafe: Business = {
  id: 'cafe',
  name: 'Café del Río',
  category: 'Cafetería',
  locationSummary: 'Torre 1, apartamento 101, entrada por la portería norte',
  hasPhysicalStore: true,
  whatsappNumber: '573001111111',
  websiteUrl: null,
  openingHours: [],
  mapsUrl: null,
  description: null,
  instagramUrl: null,
  hasCatalog: false,
  closedOn: null,
};

const desserts: Business = {
  id: 'desserts',
  name: 'Dulces de Ana',
  category: 'Postres',
  locationSummary: 'Torre 3',
  hasPhysicalStore: false,
  whatsappNumber: null,
  websiteUrl: null,
  openingHours: [],
  mapsUrl: null,
  description: null,
  instagramUrl: null,
  hasCatalog: false,
  closedOn: null,
};

// Directory spec, "Detail dialog hours and website rows": a business with both, and one with a website only.
const bakery: Business = {
  id: 'bakery',
  name: 'Panadería La Esquina',
  category: 'Panadería',
  locationSummary: 'Local 12',
  hasPhysicalStore: true,
  whatsappNumber: null,
  websiteUrl: 'https://example.com/panaderia/',
  openingHours: [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, opens: '08:00', closes: '18:00' })),
  mapsUrl: null,
  description: null,
  instagramUrl: null,
  hasCatalog: false,
  closedOn: null,
};

const tutoring: Business = {
  id: 'tutoring',
  name: 'Tutorías de Matemáticas',
  category: 'Educación',
  locationSummary: 'Torre 5',
  hasPhysicalStore: false,
  whatsappNumber: null,
  websiteUrl: 'https://example.com/tutorias',
  openingHours: [],
  mapsUrl: null,
  description: null,
  instagramUrl: null,
  hasCatalog: false,
  closedOn: null,
};

// Directory spec, "Maps link": a business with a link to its Google Maps listing and no WhatsApp,
// so the Maps link is the only link in the dialog.
const pharmacy: Business = {
  ...desserts,
  id: 'pharmacy',
  name: 'Droguería La Alameda',
  locationSummary: 'Local 4, Centro Comercial Alameda',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Droguer%C3%ADa&query_place_id=EXAMPLE_PLACE_ID',
};

// Directory spec, "Instagram link": after "Página web" when there is one, otherwise after "Ubicación".
const instagramUrl = 'https://www.instagram.com/example.panaderia/';
const bakeryOnInstagram: Business = { ...bakery, id: 'bakery-instagram', name: 'Panadería con Instagram', instagramUrl };
const dessertsOnInstagram: Business = { ...desserts, id: 'desserts-instagram', name: 'Postres con Instagram', instagramUrl };

// Directory spec, "Business description": a paragraph below the rows, in full and as plain text.
const description =
  'Pan artesanal, tortas por encargo y café recién hecho. Pedidos con un día de anticipación para cumpleaños y reuniones del conjunto.';
const bakeryWithDescription: Business = { ...bakery, id: 'bakery-description', name: 'Panadería con descripción', description };
const bakeryWithMarkup: Business = { ...bakery, id: 'bakery-markup', name: 'Panadería con marcas', description: '<b>Pan</b> artesanal' };

async function renderDirectory(queryClient: QueryClient = createQueryClient(), businesses: Business[] = [cafe, desserts]) {
  fetchBusinessesMock.mockResolvedValue(businesses);
  render(
    <QueryClientProvider client={queryClient}>
      <Directory />
    </QueryClientProvider>,
  );
  await screen.findByRole('region', { name: 'Todos los negocios' });
}

/** Opens a tile from the results section and returns its "Ver detalles" button. */
function openTile(business: Business): HTMLElement {
  const results = screen.getByRole('region', { name: 'Todos los negocios' });
  const opener = within(results).getByRole('button', { name: `Ver detalles de ${business.name}` });
  fireEvent.click(opener);
  return opener;
}

function openDialog(): HTMLDialogElement | null {
  return document.querySelector('dialog[open]');
}

// Monday 09:00 in Colombia: the bakery is open (add-store-open-status, directory spec "Store open status").
const MONDAY_NINE = new Date('2026-12-07T14:00:00Z');

afterEach(() => {
  fetchBusinessesMock.mockReset();
  vi.useRealTimers();
});

describe('BusinessDetailDialog: content', () => {
  it('shows a dialog named after the business with its category, badge, and full location', async () => {
    await renderDirectory();

    openTile(cafe);

    const dialog = screen.getByRole('dialog', { name: 'Café del Río' });
    expect(within(dialog).getByRole('heading', { name: 'Café del Río' })).toBeInTheDocument();
    expect(within(dialog).getByText('Cafetería')).toBeInTheDocument();
    expect(within(dialog).getByText('En tienda')).toBeInTheDocument();
    expect(within(dialog).getByText('Ubicación')).toBeInTheDocument();
    expect(within(dialog).getByText(cafe.locationSummary)).toBeInTheDocument();
  });

  it('shows the WhatsApp button with its visible text as the accessible name', async () => {
    await renderDirectory();

    openTile(cafe);

    const link = within(screen.getByRole('dialog')).getByRole('link');
    expect(link).toHaveAccessibleName('Escribir por WhatsApp');
    expect(link).toHaveTextContent('Escribir por WhatsApp');
    expect(link).toHaveAttribute('href', `https://wa.me/573001111111?text=${greeting}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('shows the no-WhatsApp message when the business has no number', async () => {
    await renderDirectory();

    openTile(desserts);

    const dialog = screen.getByRole('dialog', { name: 'Dulces de Ana' });
    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument();
    expect(within(dialog).getByText('Este negocio no tiene WhatsApp registrado')).toBeInTheDocument();
  });

  it('renders no other business fields', async () => {
    await renderDirectory();

    openTile(cafe);

    // AC-8.3: the dialog text is exactly these values; the id and the raw number never appear.
    expect(openDialog()?.textContent).toBe(
      ['Cafetería', 'Café del Río', 'En tienda', 'Ubicación', cafe.locationSummary, 'Escribir por WhatsApp'].join(''),
    );
  });
});

describe('BusinessDetailDialog: opening hours and website rows', () => {
  it('shows "Horario" and then "Página web" below "Ubicación", and nothing else', async () => {
    // A fixed clock, since the "Horario" row starts with the status now (directory spec, "Detail dialog hours and
    // website rows", scenario "Status in the hours row").
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MONDAY_NINE);
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    expect(openDialog()?.textContent).toBe(
      [
        'Panadería',
        'Panadería La Esquina',
        'En tienda',
        'Ubicación',
        'Local 12',
        'Horario',
        'Abierto · cierra a las 6:00 p. m.',
        'Lunes a viernes · 8:00 a. m. – 6:00 p. m.',
        'Sábado y domingo · Cerrado',
        'Página web',
        'example.com/panaderia',
        'Este negocio no tiene WhatsApp registrado',
      ].join(''),
    );
  });

  it('shows each group of days on its own line', async () => {
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    const dialog = screen.getByRole('dialog', { name: bakery.name });
    expect(within(dialog).getByText('Lunes a viernes · 8:00 a. m. – 6:00 p. m.')).toBeInTheDocument();
    expect(within(dialog).getByText('Sábado y domingo · Cerrado')).toBeInTheDocument();
  });

  it('shows the website row right after "Ubicación" when there are no hours', async () => {
    await renderDirectory(createQueryClient(), [tutoring]);

    openTile(tutoring);

    const dialog = screen.getByRole('dialog', { name: tutoring.name });
    expect(within(dialog).queryByText('Horario')).not.toBeInTheDocument();
    expect(openDialog()?.textContent).toContain('UbicaciónTorre 5Página webexample.com/tutorias');
  });

  it('shows neither row without hours and without a website', async () => {
    await renderDirectory();

    openTile(cafe);

    const dialog = screen.getByRole('dialog', { name: cafe.name });
    expect(within(dialog).queryByText('Horario')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Página web')).not.toBeInTheDocument();
  });

  it('links to the website in a new tab, with the address as its name and a hidden icon', async () => {
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    const link = within(screen.getByRole('dialog', { name: bakery.name })).getByRole('link');
    expect(link).toHaveAccessibleName('example.com/panaderia');
    expect(link).toHaveAttribute('href', 'https://example.com/panaderia/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('BusinessDetailDialog: Maps link', () => {
  it('shows "Ver en Google Maps" below the location summary, in the "Ubicación" row', async () => {
    await renderDirectory(createQueryClient(), [pharmacy]);

    openTile(pharmacy);

    expect(openDialog()?.textContent).toContain('UbicaciónLocal 4, Centro Comercial AlamedaVer en Google Maps');
  });

  it('links to the listing in a new tab, with the text as its name and a hidden icon', async () => {
    await renderDirectory(createQueryClient(), [pharmacy]);

    openTile(pharmacy);

    const link = within(screen.getByRole('dialog', { name: pharmacy.name })).getByRole('link');
    expect(link).toHaveAccessibleName('Ver en Google Maps');
    expect(link).toHaveTextContent('Ver en Google Maps');
    expect(link).toHaveAttribute('href', pharmacy.mapsUrl);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows no link and no text in its place without a Maps link', async () => {
    await renderDirectory();

    openTile(desserts);

    const dialog = screen.getByRole('dialog', { name: desserts.name });
    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Ver en Google Maps')).not.toBeInTheDocument();
  });
});

describe('BusinessDetailDialog: Instagram row', () => {
  it('shows "Instagram" after "Página web", with "@" and the handle as the link text', async () => {
    // A fixed clock, since the "Horario" row starts with the status now (directory spec, "Detail dialog hours and
    // website rows", scenario "Status in the hours row").
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MONDAY_NINE);
    await renderDirectory(createQueryClient(), [bakeryOnInstagram]);

    openTile(bakeryOnInstagram);

    expect(openDialog()?.textContent).toBe(
      [
        'Panadería',
        'Panadería con Instagram',
        'En tienda',
        'Ubicación',
        'Local 12',
        'Horario',
        'Abierto · cierra a las 6:00 p. m.',
        'Lunes a viernes · 8:00 a. m. – 6:00 p. m.',
        'Sábado y domingo · Cerrado',
        'Página web',
        'example.com/panaderia',
        'Instagram',
        '@example.panaderia',
        'Este negocio no tiene WhatsApp registrado',
      ].join(''),
    );
  });

  it('shows the row right after "Ubicación" without hours and without a website', async () => {
    await renderDirectory(createQueryClient(), [dessertsOnInstagram]);

    openTile(dessertsOnInstagram);

    expect(openDialog()?.textContent).toContain('UbicaciónTorre 3Instagram@example.panaderia');
  });

  it('links to the profile in a new tab, with the handle as its name and a hidden icon', async () => {
    await renderDirectory(createQueryClient(), [dessertsOnInstagram]);

    openTile(dessertsOnInstagram);

    const link = within(screen.getByRole('dialog', { name: dessertsOnInstagram.name })).getByRole('link');
    expect(link).toHaveAccessibleName('@example.panaderia');
    expect(link).toHaveAttribute('href', instagramUrl);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows no row and no text in its place without an Instagram link', async () => {
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    const dialog = screen.getByRole('dialog', { name: bakery.name });
    expect(within(dialog).queryByText('Instagram')).not.toBeInTheDocument();
    expect(openDialog()?.textContent).toContain('example.com/panaderiaEste negocio no tiene WhatsApp registrado');
  });
});

// jsdom does no layout, so each test says whether the limited paragraph overflows its three lines.
function layoutDescription({ overflows }: { overflows: boolean }) {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(60);
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(overflows ? 120 : 60);
}

/** The block between the header (category, name, badge) and the rows. */
function blockBeforeRows(): Element | null | undefined {
  return openDialog()?.querySelector('dl')?.previousElementSibling;
}

describe('BusinessDetailDialog: description (directory spec, "Business description")', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the description between the badge and the rows', async () => {
    layoutDescription({ overflows: false });
    await renderDirectory(createQueryClient(), [bakeryWithDescription]);

    openTile(bakeryWithDescription);

    expect(blockBeforeRows()).toHaveTextContent(description);
    expect(blockBeforeRows()?.previousElementSibling?.querySelector('h2')).toHaveTextContent(bakeryWithDescription.name);
    expect(openDialog()?.textContent).toContain(`En tienda${description}Ubicación`);
  });

  it('shows a description that fits in three lines with no button (scenario "A short description")', async () => {
    layoutDescription({ overflows: false });
    await renderDirectory(createQueryClient(), [bakeryWithDescription]);

    openTile(bakeryWithDescription);

    const dialog = screen.getByRole('dialog', { name: bakeryWithDescription.name });
    expect(within(dialog).queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument();
  });

  it('limits a longer description to three lines, with "Ver más" (scenario "A long description")', async () => {
    layoutDescription({ overflows: true });
    await renderDirectory(createQueryClient(), [bakeryWithDescription]);

    openTile(bakeryWithDescription);

    const dialog = screen.getByRole('dialog', { name: bakeryWithDescription.name });
    expect(within(dialog).getByText(description)).toHaveClass('line-clamp-3');
    const button = within(dialog).getByRole('button', { name: 'Ver más' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveAttribute('aria-controls', within(dialog).getByText(description).id);
  });

  it('shows the full text with "Ver más", then limits it again with "Ver menos" (scenario "Expanding and limiting")', async () => {
    layoutDescription({ overflows: true });
    await renderDirectory(createQueryClient(), [bakeryWithDescription]);
    openTile(bakeryWithDescription);
    const dialog = screen.getByRole('dialog', { name: bakeryWithDescription.name });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Ver más' }));

    expect(within(dialog).getByText(description)).not.toHaveClass('line-clamp-3');
    const less = within(dialog).getByRole('button', { name: 'Ver menos' });
    expect(less).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(less);

    expect(within(dialog).getByText(description)).toHaveClass('line-clamp-3');
    expect(within(dialog).getByRole('button', { name: 'Ver más' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps the same button, and the focus on it, when expanding and limiting', async () => {
    layoutDescription({ overflows: true });
    await renderDirectory(createQueryClient(), [bakeryWithDescription]);
    openTile(bakeryWithDescription);
    const dialog = screen.getByRole('dialog', { name: bakeryWithDescription.name });
    const button = within(dialog).getByRole('button', { name: 'Ver más' });
    button.focus();

    fireEvent.click(button);

    expect(within(dialog).getByRole('button', { name: 'Ver menos' })).toBe(button);
    expect(button).toHaveFocus();
    expect(button).toHaveTextContent(/^Ver menos$/);

    fireEvent.click(button);

    expect(within(dialog).getByRole('button', { name: 'Ver más' })).toBe(button);
    expect(button).toHaveFocus();
  });

  it('opens every business limited again, even after one was expanded (scenario "Another business")', async () => {
    layoutDescription({ overflows: true });
    await renderDirectory(createQueryClient(), [bakeryWithDescription, bakeryWithMarkup]);
    openTile(bakeryWithDescription);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ver más' }));

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar' }));
    openTile(bakeryWithMarkup);

    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ver más' })).toBeInTheDocument();

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar' }));
    openTile(bakeryWithDescription);

    expect(within(screen.getByRole('dialog')).getByText(description)).toHaveClass('line-clamp-3');
  });

  it('shows no paragraph and no button without a description (scenario "A business without a description")', async () => {
    layoutDescription({ overflows: true });
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    expect(blockBeforeRows()?.querySelector('h2')).toHaveTextContent(bakery.name);
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument();
  });

  it('shows markup as text, never as elements', async () => {
    layoutDescription({ overflows: false });
    await renderDirectory(createQueryClient(), [bakeryWithMarkup]);

    openTile(bakeryWithMarkup);

    const dialog = screen.getByRole('dialog', { name: bakeryWithMarkup.name });
    expect(within(dialog).getByText('<b>Pan</b> artesanal')).toBeInTheDocument();
    expect(dialog.querySelector('b')).toBeNull();
  });
});

describe('BusinessDetailDialog: closing', () => {
  it('closes with "Cerrar" and returns focus to the tile that opened it', async () => {
    await renderDirectory();
    const opener = openTile(cafe);

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar' }));

    expect(openDialog()).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('closes on a click on the dialog element itself (the backdrop)', async () => {
    await renderDirectory();
    const opener = openTile(cafe);

    fireEvent.click(screen.getByRole('dialog'));

    expect(openDialog()).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('stays open on a click inside its content', async () => {
    await renderDirectory();
    openTile(cafe);

    fireEvent.click(within(screen.getByRole('dialog')).getByText('Ubicación'));

    expect(openDialog()).not.toBeNull();
  });

  it('can be opened again for another business after closing', async () => {
    await renderDirectory();
    openTile(cafe);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar' }));

    openTile(desserts);

    expect(screen.getByRole('dialog', { name: 'Dulces de Ana' })).toBeInTheDocument();
  });
});

describe('BusinessDetailDialog: page around it', () => {
  it('sets overflow-hidden on html only while the dialog is open (AC-8.8)', async () => {
    await renderDirectory();
    const html = document.documentElement;
    expect(html).not.toHaveClass('overflow-hidden');

    openTile(cafe);
    expect(html).toHaveClass('overflow-hidden');

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar' }));
    expect(html).not.toHaveClass('overflow-hidden');
  });

  it('does not change the page URL when opening and closing (AC-8.9)', async () => {
    await renderDirectory();
    const before = window.location.href;

    openTile(cafe);
    expect(window.location.href).toBe(before);

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar' }));
    expect(window.location.href).toBe(before);
  });

  it('closes when a reload removes the open business', async () => {
    const queryClient = createQueryClient();
    await renderDirectory(queryClient);
    openTile(desserts);
    expect(openDialog()).not.toBeNull();

    fetchBusinessesMock.mockResolvedValue([cafe]);
    await act(() => queryClient.refetchQueries());

    // TanStack Query notifies components on a later tick, so wait for the new data to render.
    await waitFor(() => expect(openDialog()).toBeNull());
    expect(document.documentElement).not.toHaveClass('overflow-hidden');
  });
});

// Directory spec, "Business detail dialog" and "No hours in admin mode"; business-editing spec, "Admin mode".
describe('BusinessDetailDialog: admin mode', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('shows no editing control or admin text without ?admin', async () => {
    await renderDirectory(createQueryClient(), [bakery, tutoring]);

    openTile(bakery);

    const dialog = screen.getByRole('dialog', { name: bakery.name });
    expect(within(dialog).queryByRole('button', { name: 'Editar con IA' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText('Sin horario registrado')).not.toBeInTheDocument();
  });

  it('shows "Editar con IA" in the "Horario" row with ?admin', async () => {
    window.history.replaceState(null, '', '/?admin');
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    const dialog = screen.getByRole('dialog', { name: bakery.name });
    expect(within(dialog).getByText('Lunes a viernes · 8:00 a. m. – 6:00 p. m.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Editar con IA' })).toBeInTheDocument();
  });

  it('puts "Editar con IA" right after the "Horario" label, before the hours, so Tab follows what is seen', async () => {
    window.history.replaceState(null, '', '/?admin');
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    const dialog = screen.getByRole('dialog', { name: bakery.name });
    const label = within(dialog).getByText('Horario');
    const editButton = within(dialog).getByRole('button', { name: 'Editar con IA' });
    const firstLine = within(dialog).getByText('Lunes a viernes · 8:00 a. m. – 6:00 p. m.');
    expect(label.compareDocumentPosition(editButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(editButton.compareDocumentPosition(firstLine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the "Horario" row with "Sin horario registrado" for a business without hours', async () => {
    window.history.replaceState(null, '', '/?admin=1');
    await renderDirectory(createQueryClient(), [tutoring]);

    openTile(tutoring);

    const dialog = screen.getByRole('dialog', { name: tutoring.name });
    expect(within(dialog).getByText('Horario')).toBeInTheDocument();
    expect(within(dialog).getByText('Sin horario registrado')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Editar con IA' })).toBeInTheDocument();
  });

  // Business-editing spec, "Closed today control", scenarios "Where it is shown" and "No switch".
  it('shows "Recibir pedidos hoy" under the "Horario" row for a business with a catalog, with its hint below', async () => {
    window.history.replaceState(null, '', '/?admin');
    const store: Business = { ...bakery, id: 'store', name: 'Panadería con catálogo', hasCatalog: true };
    await renderDirectory(createQueryClient(), [store]);

    openTile(store);

    const dialog = screen.getByRole('dialog', { name: store.name });
    const toggle = within(dialog).getByRole('switch', { name: 'Recibir pedidos hoy' });
    const lastLine = within(dialog).getByText('Lunes a viernes · 8:00 a. m. – 6:00 p. m.');
    const hint = within(dialog).getByText('Según el horario');
    expect(lastLine.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(dialog).getByText('Horario').closest('div')).toContainElement(toggle);
  });

  it('shows no switch in admin mode for a business without a catalog', async () => {
    window.history.replaceState(null, '', '/?admin');
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    const dialog = screen.getByRole('dialog', { name: bakery.name });
    expect(within(dialog).queryByRole('switch')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Recibir pedidos hoy')).not.toBeInTheDocument();
  });

  it('shows no switch outside admin mode', async () => {
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    const dialog = screen.getByRole('dialog', { name: bakery.name });
    expect(within(dialog).queryByRole('switch')).not.toBeInTheDocument();
  });

  it('keeps the list and search working as usual', async () => {
    window.history.replaceState(null, '', '/?admin');
    await renderDirectory(createQueryClient(), [bakery, tutoring]);

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar negocios' }), { target: { value: 'tutorías' } });

    const results = screen.getByRole('region', { name: 'Resultados' });
    expect(within(results).getByText('1 negocio')).toBeInTheDocument();
  });
});

// directory spec, "Detail dialog hours and website rows", scenarios "Status in the hours row" and "No status in the
// hours row", and "Store open status"; add-store-open-status design D-7, D-10.
describe('BusinessDetailDialog: status line', () => {
  const OPEN_LINE = 'Abierto · cierra a las 6:00 p. m.';
  const FIRST_HOURS_LINE = 'Lunes a viernes · 8:00 a. m. – 6:00 p. m.';

  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  function isBefore(first: Element, second: Element): boolean {
    return (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  }

  it('shows the status first in the "Horario" row, above the hours, with its dot hidden', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MONDAY_NINE);
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    const dialog = screen.getByRole('dialog', { name: bakery.name });
    const label = within(dialog).getByText('Horario');
    const line = within(dialog).getByText(OPEN_LINE);
    expect(label.closest('div')).toContainElement(line);
    expect(isBefore(label, line)).toBe(true);
    expect(isBefore(line, within(dialog).getByText(FIRST_HOURS_LINE))).toBe(true);
    const hidden = (line.parentElement as HTMLElement).querySelectorAll('[aria-hidden="true"]');
    expect(hidden).toHaveLength(1);
    expect(hidden[0]).toHaveTextContent('');
  });

  it('puts the line after "Editar con IA" in admin mode, so the Tab order does not change', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MONDAY_NINE);
    window.history.replaceState(null, '', '/?admin');
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);

    const dialog = screen.getByRole('dialog', { name: bakery.name });
    const editButton = within(dialog).getByRole('button', { name: 'Editar con IA' });
    const line = within(dialog).getByText(OPEN_LINE);
    expect(isBefore(editButton, line)).toBe(true);
    expect(isBefore(line, within(dialog).getByText(FIRST_HOURS_LINE))).toBe(true);
  });

  it('shows "Cerrado hoy · abre …" for a business closed today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MONDAY_NINE);
    const closedToday: Business = { ...bakery, closedOn: '2026-12-07' };
    await renderDirectory(createQueryClient(), [closedToday]);

    openTile(closedToday);

    const dialog = screen.getByRole('dialog', { name: bakery.name });
    expect(within(dialog).getByText('Cerrado hoy · abre mañana a las 8:00 a. m.')).toBeInTheDocument();
    expect(within(dialog).queryByText(OPEN_LINE)).not.toBeInTheDocument();
  });

  it.each([
    ['outside admin mode', '/'],
    ['in admin mode', '/?admin'],
  ])('shows no line for a business without hours, %s', async (_case, address) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MONDAY_NINE);
    window.history.replaceState(null, '', address);
    await renderDirectory(createQueryClient(), [tutoring]);

    openTile(tutoring);

    const dialog = screen.getByRole('dialog', { name: tutoring.name });
    expect(within(dialog).queryByText(/^(Abierto|Cerrado)/)).not.toBeInTheDocument();
  });

  it('changes the line within one minute when the business closes', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    // Monday 17:59:30 in Colombia.
    vi.setSystemTime(new Date('2026-12-07T22:59:30Z'));
    await renderDirectory(createQueryClient(), [bakery]);

    openTile(bakery);
    const dialog = screen.getByRole('dialog', { name: bakery.name });
    expect(within(dialog).getByText(OPEN_LINE)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(within(dialog).getByText('Cerrado · abre mañana a las 8:00 a. m.')).toBeInTheDocument();
    expect(within(dialog).queryByText(OPEN_LINE)).not.toBeInTheDocument();
  });
});

// business-editing spec, "Hours editor and the on-screen keyboard"; fix-hours-editor-keyboard design D-2. jsdom has no
// layout, so these check what the dialog asks for; the place itself is checked on a phone.
describe('BusinessDetailDialog: on-screen keyboard', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Opens the hours editor of a business, with a key kept for the tab. */
  async function openEditor(business: Business = bakery) {
    window.history.replaceState(null, '', '/?admin');
    setAdminKey('test-key');
    await renderDirectory(createQueryClient(), [business]);
    openTile(business);
    const dialog = screen.getByRole('dialog', { name: business.name });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Editar con IA' }));
    return { dialog, textBox: within(dialog).getByLabelText('¿Qué cambia en el horario?') };
  }

  it('moves above the keyboard and scrolls the focused text box into view', async () => {
    const { openKeyboard } = stubVisualViewport();
    const { dialog, textBox } = await openEditor();
    expect(textBox).toHaveFocus();
    expect(dialog).not.toHaveAttribute('style');
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');

    openKeyboard();

    expect(dialog.style.getPropertyValue('--visible-bottom')).toBe('300px');
    expect(dialog.style.getPropertyValue('--visible-height')).toBe('468px');
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts).toEqual([textBox]);
  });

  it('does not scroll back to the text box when only the place of the visible area changes', async () => {
    const { openKeyboard, change } = stubVisualViewport();
    const { dialog } = await openEditor();
    openKeyboard();
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');

    change({ offsetTop: 100 }, 'scroll');

    expect(dialog.style.getPropertyValue('--visible-bottom')).toBe('200px');
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('returns to its place without scrolling when the keyboard closes', async () => {
    const { openKeyboard, closeKeyboard } = stubVisualViewport();
    const { dialog } = await openEditor();
    openKeyboard();
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');

    closeKeyboard();

    expect(dialog.style.getPropertyValue('--visible-bottom')).toBe('');
    expect(dialog.style.getPropertyValue('--visible-height')).toBe('');
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('scrolls nothing when the focus is not in the text box', async () => {
    const { openKeyboard } = stubVisualViewport();
    const { dialog } = await openEditor();
    within(dialog).getByRole('button', { name: 'Cancelar' }).focus();
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');

    openKeyboard();

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  // Scenario "The WhatsApp area"; design D-4.
  it.each([
    ['"Escribir por WhatsApp"', cafe, 'Escribir por WhatsApp'],
    ['the no-WhatsApp message', bakery, 'Este negocio no tiene WhatsApp registrado'],
  ])('hides %s while the keyboard is open, and shows it again when it closes', async (_case, business, text) => {
    const { openKeyboard, closeKeyboard } = stubVisualViewport();
    const { dialog } = await openEditor(business);
    expect(within(dialog).getByText(text)).toBeInTheDocument();

    openKeyboard();
    expect(within(dialog).queryByText(text)).not.toBeInTheDocument();

    closeKeyboard();
    expect(within(dialog).getByText(text)).toBeInTheDocument();
  });
});
