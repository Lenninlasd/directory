import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses, type Business } from '../../../src/api/businesses.ts';
import { fetchCatalog } from '../../../src/api/catalog.ts';
import { renderStorePage, SATURDAY, storeBusiness, storeCatalog } from './storeFixtures.tsx';

vi.mock('../../../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
vi.mock('../../../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(),
}));

const fetchBusinessesMock = vi.mocked(fetchBusinesses);
const fetchCatalogMock = vi.mocked(fetchCatalog);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SATURDAY);
});

afterEach(() => {
  vi.useRealTimers();
  fetchBusinessesMock.mockReset();
  fetchCatalogMock.mockReset();
  document.documentElement.classList.remove('overflow-hidden');
});

/**
 * Opens the store page of `business` and its information dialog from the summary of the left column. The page
 * renders the summary twice, and CSS shows one (design D-14); jsdom shows both.
 */
async function openDialog(business: Business = storeBusiness()) {
  fetchBusinessesMock.mockResolvedValue([business]);
  fetchCatalogMock.mockResolvedValue(storeCatalog);
  renderStorePage(business.id);
  const [opener] = await screen.findAllByRole('button', { name: 'Información del negocio' });
  if (opener === undefined) {
    throw new Error('No "Información del negocio" button');
  }
  opener.focus();
  fireEvent.click(opener);
  return { opener, dialog: screen.getByRole('dialog', { name: business.name }) };
}

/** The `dd` texts of the row labeled `label`. */
function rowValues(dialog: HTMLElement, label: string): (string | null)[] {
  const term = within(dialog).getByText(label, { selector: 'dt, dt *' }).closest('div');
  expect(term).not.toBeNull();
  return Array.from((term as HTMLElement).querySelectorAll('dd')).map((value) => value.textContent);
}

// directory spec, "Store page information dialog"; add-store-page design D-17.
describe('BusinessInfoDialog', () => {
  it('opens from "Información del negocio" with the business name as its title', async () => {
    const { dialog } = await openDialog();

    expect(dialog).toHaveAttribute('open');
    expect(within(dialog).getByRole('heading', { name: 'Panadería La Esquina' })).toBeInTheDocument();
  });

  it('shows the category, the store type badge, and the whole description', async () => {
    const { dialog } = await openDialog();

    expect(within(dialog).getByText('Panadería')).toBeInTheDocument();
    expect(within(dialog).getByText('En tienda')).toBeInTheDocument();
    const description = within(dialog).getByText(/Pan artesanal/);
    expect(description.textContent).toBe('Pan artesanal todos los días.\nTortas por encargo.');
    expect(description).not.toHaveClass('line-clamp-3');
  });

  it('shows "Solo domicilios" for a business without a physical store', async () => {
    const { dialog } = await openDialog(storeBusiness({ hasPhysicalStore: false }));

    expect(within(dialog).getByText('Solo domicilios')).toBeInTheDocument();
  });

  it('shows the location with its Maps link', async () => {
    const { dialog } = await openDialog();

    expect(rowValues(dialog, 'Ubicación')).toEqual(['Torre 2, local 3', 'Ver en Google Maps']);
    expect(within(dialog).getByRole('link', { name: 'Ver en Google Maps' })).toHaveAttribute(
      'href',
      'https://maps.app.goo.gl/abc123',
    );
  });

  it('shows the hours of today first, and then the lines of the week', async () => {
    const { dialog } = await openDialog();

    expect(rowValues(dialog, 'Horario')).toEqual([
      'Hoy · 8:00 a. m. – 2:00 p. m.',
      'Lunes · 7:00 a. m. – 7:00 p. m.',
      'Martes a viernes · Cerrado',
      'Sábado · 8:00 a. m. – 2:00 p. m.',
      'Domingo · Cerrado',
    ]);
  });

  it('links the website and Instagram with the texts of the detail dialog', async () => {
    const { dialog } = await openDialog();

    expect(rowValues(dialog, 'Página web')).toEqual(['laesquina.example.com']);
    expect(within(dialog).getByRole('link', { name: 'laesquina.example.com' })).toHaveAttribute(
      'href',
      'https://laesquina.example.com',
    );
    expect(rowValues(dialog, 'Instagram')).toEqual(['@laesquina']);
    expect(within(dialog).getByRole('link', { name: '@laesquina' })).toHaveAttribute(
      'href',
      'https://www.instagram.com/laesquina',
    );
  });

  it('leaves out the rows and the description without data', async () => {
    const { dialog } = await openDialog(
      storeBusiness({ description: null, openingHours: [], websiteUrl: null, instagramUrl: null, mapsUrl: null }),
    );

    expect(rowValues(dialog, 'Ubicación')).toEqual(['Torre 2, local 3']);
    for (const label of ['Horario', 'Página web', 'Instagram']) {
      expect(within(dialog).queryByText(label)).not.toBeInTheDocument();
    }
    expect(within(dialog).queryByText(/Pan artesanal/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'Ver en Google Maps' })).not.toBeInTheDocument();
  });

  it('links "Escribir por WhatsApp" to the number with the greeting, with the official glyph', async () => {
    const { dialog } = await openDialog();

    const whatsapp = within(dialog).getByRole('link', { name: 'Escribir por WhatsApp' });
    expect(whatsapp).toHaveAttribute(
      'href',
      `https://wa.me/573001234567?text=${encodeURIComponent('Hola, te encontré en el directorio de Alameda del Río')}`,
    );
    expect(whatsapp).toHaveAttribute('target', '_blank');
    expect(whatsapp.querySelector('svg')).not.toBeNull();
  });

  it('shows "Este negocio no tiene WhatsApp registrado" for a business without a valid number', async () => {
    const { dialog } = await openDialog(storeBusiness({ whatsappNumber: null }));

    expect(within(dialog).getByText('Este negocio no tiene WhatsApp registrado')).toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'Escribir por WhatsApp' })).not.toBeInTheDocument();
  });

  it('keeps the page from scrolling while open, and closes with "Cerrar", focusing "Información del negocio"', async () => {
    const { opener, dialog } = await openDialog();
    expect(document.documentElement).toHaveClass('overflow-hidden');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

    expect(dialog).not.toHaveAttribute('open');
    expect(document.documentElement).not.toHaveClass('overflow-hidden');
    expect(opener).toHaveFocus();
  });

  it('closes on a tap outside its content, on the backdrop', async () => {
    const { opener, dialog } = await openDialog();

    fireEvent.click(dialog);

    expect(dialog).not.toHaveAttribute('open');
    expect(opener).toHaveFocus();
  });
});
