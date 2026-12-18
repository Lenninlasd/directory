import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses, type Business } from '../../../src/api/businesses.ts';
import { fetchCatalog, type Catalog } from '../../../src/api/catalog.ts';
import { BUSINESS_ID, catalogProduct, renderStorePage, SATURDAY, storeBusiness } from './storeFixtures.tsx';

vi.mock('../../../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
vi.mock('../../../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(),
}));

const fetchBusinessesMock = vi.mocked(fetchBusinesses);
const fetchCatalogMock = vi.mocked(fetchCatalog);

const FRESA_PHOTO = `${'c'.repeat(64)}.jpg`;
const NAPOLEON_PHOTO = `${'d'.repeat(64)}.jpg`;

// The examples of the spec: "Postre de Fresa" with no variant, and "Napoleón" with a photo only on "1/2 Libra".
const catalogWithPhotos: Catalog = {
  currency: 'COP',
  products: [
    catalogProduct('fresa', 'Postres', 'Postre de Fresa', {
      price: 9000,
      description: 'Fresas frescas con crema y galleta.',
      photo: FRESA_PHOTO,
    }),
    catalogProduct('napoleon-libra', 'Postres', 'Napoleón', { variant: '1 Libra', price: 30000 }),
    catalogProduct('napoleon-media', 'Postres', 'Napoleón', { variant: '1/2 Libra', price: 16000, photo: NAPOLEON_PHOTO }),
    catalogProduct('tinto', 'Bebidas', 'Tinto', { price: 2500 }),
  ],
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SATURDAY);
  fetchCatalogMock.mockResolvedValue(catalogWithPhotos);
});

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
  fetchBusinessesMock.mockReset();
  fetchCatalogMock.mockReset();
});

async function renderCatalog(business: Business = storeBusiness()): Promise<void> {
  fetchBusinessesMock.mockResolvedValue([business]);
  renderStorePage();
  await screen.findByRole('heading', { level: 1, name: business.name });
}

/** Opens the dialog of `productName` from its photo, as a keyboard user does: the photo has the focus. */
function openDialog(productName: string): { photo: HTMLElement; dialog: HTMLElement } {
  const photo = screen.getByRole('button', { name: `Ver foto de ${productName}` });
  photo.focus();
  fireEvent.click(photo);
  return { photo, dialog: screen.getByRole('dialog', { name: productName }) };
}

function productDialogs(productName: string): HTMLElement[] {
  return screen.queryAllByRole('dialog', { name: productName, hidden: true });
}

// directory spec, "Store page product dialog"; add-product-photos design D-16 to D-18.
describe('ProductDialog', () => {
  it('opens from "Ver foto de Postre de Fresa" with the large photo, its name, its description, and its price', async () => {
    await renderCatalog();
    const { dialog } = openDialog('Postre de Fresa');

    expect(within(dialog).getByRole('heading', { level: 2, name: 'Postre de Fresa' })).toBeInTheDocument();
    expect(within(dialog).getByRole('img', { name: 'Foto de Postre de Fresa' })).toHaveAttribute(
      'src',
      `/photos/${FRESA_PHOTO}`,
    );
    expect(within(dialog).getByText('Fresas frescas con crema y galleta.')).toBeInTheDocument();
    expect(within(dialog).getByText('$ 9.000')).toBeInTheDocument();
    const add = within(dialog).getByRole('button', { name: 'Agregar Postre de Fresa' });
    expect(add).toHaveTextContent('Agregar');
    expect(document.documentElement).toHaveClass('overflow-hidden');
  });

  it('shows a row per size, each with its label, its price, and its own control', async () => {
    await renderCatalog();
    const { dialog } = openDialog('Napoleón');

    expect(within(dialog).getByRole('img', { name: 'Foto de Napoleón' })).toHaveAttribute(
      'src',
      `/photos/${NAPOLEON_PHOTO}`,
    );
    expect(within(dialog).getByText('1 Libra').closest('li')).toHaveTextContent('1 Libra$ 30.000Agregar');
    expect(within(dialog).getByText('1/2 Libra').closest('li')).toHaveTextContent('1/2 Libra$ 16.000Agregar');
    expect(within(dialog).getByRole('button', { name: 'Agregar Napoleón 1 Libra' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Agregar Napoleón 1/2 Libra' })).toBeInTheDocument();
  });

  it('has a photo button only for products with a photo, and "Agregar" only inside the dialog', async () => {
    await renderCatalog();

    expect(screen.queryByRole('button', { name: 'Ver foto de Tinto' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar Postre de Fresa' })).toHaveTextContent(/^\+$/);
  });

  it('adds one unit with "Agregar", which becomes "−", "1", and "+", keeping the focus and the dialog open', async () => {
    await renderCatalog();
    const { dialog } = openDialog('Postre de Fresa');
    const add = within(dialog).getByRole('button', { name: 'Agregar Postre de Fresa' });
    add.focus();

    fireEvent.click(add);

    expect(within(dialog).getByRole('button', { name: 'Quitar uno: Postre de Fresa' })).toBeInTheDocument();
    expect(within(dialog).getByText('1')).toBeInTheDocument();
    expect(add).toHaveTextContent(/^\+$/);
    expect(add).toHaveFocus();
    expect(dialog).toHaveAttribute('open');
  });

  it('changes the same order as the catalog: the row, the order panel, and the bar show the units after closing', async () => {
    await renderCatalog();
    const { dialog } = openDialog('Napoleón');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Agregar Napoleón 1/2 Libra' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Agregar Napoleón 1/2 Libra' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

    const catalogRow = screen.getByText('1/2 Libra').closest('li') as HTMLElement;
    expect(within(catalogRow).getByText('2')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Tu pedido' })).getByText('Napoleón 1/2 Libra')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver pedido' })).toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem(`alameda.order.v1.${BUSINESS_ID}`) ?? 'null')).toEqual({
      'napoleon-media': 2,
    });
  });

  it('announces the order in its own status message, since the page behind a modal dialog is not read', async () => {
    await renderCatalog();
    const { dialog } = openDialog('Postre de Fresa');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Agregar Postre de Fresa' }));

    expect(within(dialog).getByRole('status')).toHaveTextContent('Tu pedido: 1 producto, $ 9.000');
  });

  describe('closing', () => {
    it('closes with "Cerrar", giving the focus back to the photo and the scroll back to the page', async () => {
      await renderCatalog();
      const { photo, dialog } = openDialog('Postre de Fresa');

      fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));

      expect(productDialogs('Postre de Fresa')).toHaveLength(0);
      expect(photo).toHaveFocus();
      expect(document.documentElement).not.toHaveClass('overflow-hidden');
    });

    it('closes with Escape, giving the focus back to the photo', async () => {
      await renderCatalog();
      const { photo, dialog } = openDialog('Postre de Fresa');

      // On Escape the browser closes the dialog, which the stand-in of test/setup.ts does with close().
      act(() => (dialog as HTMLDialogElement).close());

      expect(productDialogs('Postre de Fresa')).toHaveLength(0);
      expect(photo).toHaveFocus();
    });

    it('closes on a tap outside its content, on the backdrop, giving the focus back to the photo', async () => {
      await renderCatalog();
      const { photo, dialog } = openDialog('Postre de Fresa');

      fireEvent.click(dialog);

      expect(productDialogs('Postre de Fresa')).toHaveLength(0);
      expect(photo).toHaveFocus();
    });
  });

  it('is in the page only while open, so there is never more than one product dialog', async () => {
    await renderCatalog();
    expect(productDialogs('Postre de Fresa')).toHaveLength(0);
    expect(productDialogs('Napoleón')).toHaveLength(0);

    const { dialog } = openDialog('Postre de Fresa');
    expect(productDialogs('Postre de Fresa')).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    openDialog('Napoleón');

    expect(productDialogs('Postre de Fresa')).toHaveLength(0);
    expect(productDialogs('Napoleón')).toHaveLength(1);
  });

  it('while the store is closed, disables its buttons that add, which keep their names, and "−" works', async () => {
    sessionStorage.setItem(`alameda.order.v1.${BUSINESS_ID}`, JSON.stringify({ 'napoleon-libra': 2 }));
    await renderCatalog(storeBusiness({ closedOn: '2026-12-05' }));
    const { dialog } = openDialog('Napoleón');

    const add = within(dialog).getByRole('button', { name: 'Agregar Napoleón 1/2 Libra' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(add);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Quitar uno: Napoleón 1 Libra' }));

    expect(JSON.parse(sessionStorage.getItem(`alameda.order.v1.${BUSINESS_ID}`) ?? 'null')).toEqual({
      'napoleon-libra': 1,
    });
    expect(within(dialog).getByRole('img', { name: 'Foto de Napoleón' })).toBeInTheDocument();
  });

  it('shows the photo, the texts, and the prices with no quantity control for a business without WhatsApp', async () => {
    await renderCatalog(storeBusiness({ whatsappNumber: null }));
    const { dialog } = openDialog('Napoleón');

    expect(within(dialog).getByRole('img', { name: 'Foto de Napoleón' })).toBeInTheDocument();
    expect(within(dialog).getByText('$ 30.000')).toBeInTheDocument();
    expect(within(dialog).getByText('$ 16.000')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /^Agregar/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument();
  });
});
