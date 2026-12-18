import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses } from '../../../src/api/businesses.ts';
import { fetchCatalog, type Catalog } from '../../../src/api/catalog.ts';
import { UnauthorizedError } from '../../../src/api/openingHours.ts';
import { CatalogChangedError, saveProductPhoto, uploadPhoto } from '../../../src/api/productPhoto.ts';
import { getAdminKey, setAdminKey } from '../../../src/features/businesses/adminKey.ts';
import { preparePhoto } from '../../../src/features/store/preparePhoto.ts';
import { BUSINESS_ID, catalogProduct, renderStorePage, SATURDAY, storeBusiness } from './storeFixtures.tsx';

vi.mock('../../../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
vi.mock('../../../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(),
}));
// Keep the real CatalogChangedError, so the page can recognize it.
vi.mock('../../../src/api/productPhoto.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/productPhoto.ts')>()),
  uploadPhoto: vi.fn(),
  saveProductPhoto: vi.fn(),
}));
// jsdom has no canvas: preparing is tested in preparePhoto.test.ts.
vi.mock('../../../src/features/store/preparePhoto.ts', () => ({ preparePhoto: vi.fn() }));

const fetchBusinessesMock = vi.mocked(fetchBusinesses);
const fetchCatalogMock = vi.mocked(fetchCatalog);
const uploadPhotoMock = vi.mocked(uploadPhoto);
const saveProductPhotoMock = vi.mocked(saveProductPhoto);
const preparePhotoMock = vi.mocked(preparePhoto);

const OLD_PHOTO = `${'1'.repeat(64)}.jpg`;
const NEW_PHOTO = `${'2'.repeat(64)}.jpg`;
const KEY_TITLE = 'Clave de administrador';
const UNREADABLE = 'No pudimos leer esta imagen. Prueba con otra.';
const NOT_SAVED = 'No pudimos guardar la foto. Inténtalo de nuevo.';

const catalog: Catalog = {
  currency: 'COP',
  products: [
    catalogProduct('fresa', 'Postres', 'Postre de Fresa', { price: 9000, photo: OLD_PHOTO }),
    catalogProduct('napoleon-libra', 'Postres', 'Napoleón', { variant: '1 Libra', price: 30000 }),
    catalogProduct('napoleon-media', 'Postres', 'Napoleón', { variant: '1/2 Libra', price: 16000 }),
    catalogProduct('tinto', 'Bebidas', 'Tinto', { price: 2500 }),
  ],
};

/** The catalog as the API returns it after a photo was given to `productIds`. */
function catalogWith(productIds: readonly string[], photo: string): Catalog {
  return {
    ...catalog,
    products: catalog.products.map((product) => (productIds.includes(product.id) ? { ...product, photo } : product)),
  };
}

const chosenFile = new File(['the chosen file'], 'IMG_0042.HEIC', { type: 'image/heic' });
const preparedPhoto = new Blob(['prepared'], { type: 'image/jpeg' });

/** A promise with its resolve and reject, to hold a request while the page shows its progress. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SATURDAY);
  vi.stubEnv('VITE_PHOTO_UPLOADS', 'on');
  fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
  fetchCatalogMock.mockResolvedValue(catalog);
  preparePhotoMock.mockResolvedValue(preparedPhoto);
  uploadPhotoMock.mockResolvedValue(NEW_PHOTO);
  saveProductPhotoMock.mockImplementation(async ({ productIds, photo }) => catalogWith(productIds, photo));
  setAdminKey('the-key');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  sessionStorage.clear();
  fetchBusinessesMock.mockReset();
  fetchCatalogMock.mockReset();
  uploadPhotoMock.mockReset();
  saveProductPhotoMock.mockReset();
  preparePhotoMock.mockReset();
});

async function renderAdminPage(): Promise<void> {
  renderStorePage(BUSINESS_ID, { adminMode: true });
  await screen.findByRole('heading', { level: 1, name: 'Panadería La Esquina' });
}

/**
 * The catalog item of a product, found by its name in the sections of the catalog, since the order panel repeats the
 * names of the products in the order: the row of a product alone, or the one of a product with sizes.
 */
function catalogItem(productName: string): HTMLElement {
  const [name, ...others] = ['Postres', 'Bebidas'].flatMap((sectionName) => {
    const section = screen.getByRole('heading', { level: 2, name: sectionName }).closest('section') as HTMLElement;
    return within(section).queryAllByText(productName, { selector: 'p, p *' });
  });
  expect(others).toHaveLength(0);
  const item = name?.closest('li');
  expect(item).toBeDefined();
  return item as HTMLElement;
}

/** Chooses `file` in the file field next to `picker`, as the window of the device does. */
function choose(picker: HTMLElement, file: File = chosenFile): void {
  const field = picker.parentElement?.querySelector('input[type="file"]');
  expect(field).not.toBeNull();
  fireEvent.change(field as HTMLInputElement, { target: { files: [file] } });
}

function squareImage(productName: string): HTMLImageElement | null {
  return catalogItem(productName).querySelector('img');
}

// business-editing spec, "Product photo control"; add-product-photos design D-21, D-27, D-28.
describe('PhotoPicker', () => {
  it('makes the whole square of a product without a photo the button, with "Agregar foto", and opens no dialog', async () => {
    const openChooser = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await renderAdminPage();
    const item = catalogItem('Tinto');

    const picker = within(item).getByRole('button', { name: 'Agregar foto de Tinto' });
    expect(picker).toHaveTextContent('Agregar foto');
    expect(within(item).queryByRole('button', { name: 'Ver foto de Tinto' })).not.toBeInTheDocument();
    fireEvent.click(picker);

    expect(openChooser).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Tinto' })).not.toBeInTheDocument();
  });

  it('gives a product with a photo a camera that picks, and keeps the photo that opens the dialog', async () => {
    const openChooser = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await renderAdminPage();
    const item = catalogItem('Postre de Fresa');

    fireEvent.click(within(item).getByRole('button', { name: 'Cambiar foto de Postre de Fresa' }));
    expect(openChooser).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Postre de Fresa' })).not.toBeInTheDocument();

    fireEvent.click(within(item).getByRole('button', { name: 'Ver foto de Postre de Fresa' }));
    expect(screen.getByRole('dialog', { name: 'Postre de Fresa' })).toBeInTheDocument();
  });

  it('shows "Subiendo…", then the new photo without loading the page again, and announces "Foto guardada"', async () => {
    const saving = deferred<Catalog>();
    saveProductPhotoMock.mockReturnValue(saving.promise);
    await renderAdminPage();
    const picker = within(catalogItem('Tinto')).getByRole('button', { name: 'Agregar foto de Tinto' });

    choose(picker);

    expect(await within(catalogItem('Tinto')).findByText('Subiendo…')).toBeInTheDocument();
    await act(async () => saving.resolve(catalogWith(['tinto'], NEW_PHOTO)));

    expect(squareImage('Tinto')).toHaveAttribute('src', `/photos/${NEW_PHOTO}`);
    expect(within(catalogItem('Tinto')).queryByText('Subiendo…')).not.toBeInTheDocument();
    expect(within(catalogItem('Tinto')).getByRole('status')).toHaveTextContent('Foto guardada');
    expect(fetchCatalogMock).toHaveBeenCalledTimes(1);
    expect(preparePhotoMock).toHaveBeenCalledWith(chosenFile);
    expect(uploadPhotoMock).toHaveBeenCalledWith({ photo: preparedPhoto, adminKey: 'the-key' });
  });

  it('gives the photo to every size of a product', async () => {
    await renderAdminPage();

    choose(within(catalogItem('Napoleón')).getByRole('button', { name: 'Agregar foto de Napoleón' }));

    await waitFor(() => expect(squareImage('Napoleón')).toHaveAttribute('src', `/photos/${NEW_PHOTO}`));
    expect(saveProductPhotoMock).toHaveBeenCalledWith({
      businessId: BUSINESS_ID,
      productIds: ['napoleon-libra', 'napoleon-media'],
      photo: NEW_PHOTO,
      adminKey: 'the-key',
    });
  });

  it('keeps the order being prepared', async () => {
    sessionStorage.setItem(`alameda.order.v1.${BUSINESS_ID}`, JSON.stringify({ tinto: 2 }));
    await renderAdminPage();

    choose(within(catalogItem('Tinto')).getByRole('button', { name: 'Agregar foto de Tinto' }));

    await waitFor(() => expect(squareImage('Tinto')).not.toBeNull());
    expect(within(catalogItem('Tinto')).getByText('2')).toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem(`alameda.order.v1.${BUSINESS_ID}`) ?? 'null')).toEqual({ tinto: 2 });
  });

  it('keeps the focus on the button used, also once the first photo arrives', async () => {
    await renderAdminPage();
    const picker = within(catalogItem('Tinto')).getByRole('button', { name: 'Agregar foto de Tinto' });
    picker.focus();

    choose(picker);

    await waitFor(() => expect(picker).toHaveAccessibleName('Cambiar foto de Tinto'));
    expect(picker).toBeInTheDocument();
    expect(picker).toHaveFocus();
  });

  it('does nothing on its buttons while the photo is sent, and the other products work as usual', async () => {
    const saving = deferred<Catalog>();
    saveProductPhotoMock.mockReturnValueOnce(saving.promise);
    const openChooser = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await renderAdminPage();
    const picker = within(catalogItem('Tinto')).getByRole('button', { name: 'Agregar foto de Tinto' });
    choose(picker);
    await within(catalogItem('Tinto')).findByText('Subiendo…');

    expect(picker).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(picker);
    expect(openChooser).not.toHaveBeenCalled();
    fireEvent.click(within(catalogItem('Napoleón')).getByRole('button', { name: 'Agregar foto de Napoleón' }));
    expect(openChooser).toHaveBeenCalledTimes(1);

    await act(async () => saving.resolve(catalogWith(['tinto'], NEW_PHOTO)));
  });

  it('says "No pudimos leer esta imagen." under the product and sends nothing for a file that is not an image', async () => {
    preparePhotoMock.mockRejectedValue(new DOMException('Unreadable', 'InvalidStateError'));
    await renderAdminPage();

    choose(within(catalogItem('Postre de Fresa')).getByRole('button', { name: 'Cambiar foto de Postre de Fresa' }));

    expect(await within(catalogItem('Postre de Fresa')).findByRole('alert')).toHaveTextContent(UNREADABLE);
    expect(uploadPhotoMock).not.toHaveBeenCalled();
    expect(squareImage('Postre de Fresa')).toHaveAttribute('src', `/photos/${OLD_PHOTO}`);
  });

  it('says "No pudimos guardar la foto." under the product when it is not saved, keeping the previous photo', async () => {
    saveProductPhotoMock.mockRejectedValue(new Error('PUT failed with status 500'));
    await renderAdminPage();

    choose(within(catalogItem('Postre de Fresa')).getByRole('button', { name: 'Cambiar foto de Postre de Fresa' }));

    expect(await within(catalogItem('Postre de Fresa')).findByRole('alert')).toHaveTextContent(NOT_SAVED);
    expect(squareImage('Postre de Fresa')).toHaveAttribute('src', `/photos/${OLD_PHOTO}`);
    expect(fetchCatalogMock).toHaveBeenCalledTimes(1);
  });

  it('says "No pudimos guardar la foto." and loads the catalog again when it was published again', async () => {
    saveProductPhotoMock.mockRejectedValue(new CatalogChangedError());
    await renderAdminPage();

    choose(within(catalogItem('Postre de Fresa')).getByRole('button', { name: 'Cambiar foto de Postre de Fresa' }));

    expect(await within(catalogItem('Postre de Fresa')).findByRole('alert')).toHaveTextContent(NOT_SAVED);
    await waitFor(() => expect(fetchCatalogMock).toHaveBeenCalledTimes(2));
  });

  it('asks for the key when none is kept, and sends the photo once it is entered', async () => {
    sessionStorage.clear();
    await renderAdminPage();

    choose(within(catalogItem('Tinto')).getByRole('button', { name: 'Agregar foto de Tinto' }));

    const keyDialog = await screen.findByRole('dialog', { name: KEY_TITLE });
    expect(uploadPhotoMock).not.toHaveBeenCalled();
    fireEvent.change(within(keyDialog).getByLabelText(KEY_TITLE), { target: { value: 'new-key' } });
    fireEvent.click(within(keyDialog).getByRole('button', { name: 'Continuar' }));

    await waitFor(() => expect(squareImage('Tinto')).toHaveAttribute('src', `/photos/${NEW_PHOTO}`));
    expect(uploadPhotoMock).toHaveBeenCalledWith({ photo: preparedPhoto, adminKey: 'new-key' });
    expect(getAdminKey()).toBe('new-key');
  });

  it('sends nothing when the key dialog is closed without a key', async () => {
    sessionStorage.clear();
    await renderAdminPage();

    choose(within(catalogItem('Tinto')).getByRole('button', { name: 'Agregar foto de Tinto' }));
    const keyDialog = await screen.findByRole('dialog', { name: KEY_TITLE });
    fireEvent.click(within(keyDialog).getByRole('button', { name: 'Cerrar' }));

    expect(screen.queryByRole('dialog', { name: KEY_TITLE })).not.toBeInTheDocument();
    expect(uploadPhotoMock).not.toHaveBeenCalled();
    expect(within(catalogItem('Tinto')).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('forgets a wrong key, asks again showing "Clave incorrecta", and sends the same photo with the new key', async () => {
    uploadPhotoMock.mockRejectedValueOnce(new UnauthorizedError());
    await renderAdminPage();

    choose(within(catalogItem('Tinto')).getByRole('button', { name: 'Agregar foto de Tinto' }));

    const keyDialog = await screen.findByRole('dialog', { name: KEY_TITLE });
    expect(within(keyDialog).getByText('Clave incorrecta')).toBeInTheDocument();
    expect(getAdminKey()).toBeNull();
    expect(within(catalogItem('Tinto')).queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.change(within(keyDialog).getByLabelText(KEY_TITLE), { target: { value: 'right-key' } });
    fireEvent.click(within(keyDialog).getByRole('button', { name: 'Continuar' }));

    await waitFor(() => expect(squareImage('Tinto')).toHaveAttribute('src', `/photos/${NEW_PHOTO}`));
    expect(preparePhotoMock).toHaveBeenCalledTimes(1);
    expect(uploadPhotoMock).toHaveBeenLastCalledWith({ photo: preparedPhoto, adminKey: 'right-key' });
  });

  describe('in the product dialog', () => {
    function openDialog(): HTMLElement {
      fireEvent.click(within(catalogItem('Postre de Fresa')).getByRole('button', { name: 'Ver foto de Postre de Fresa' }));
      return screen.getByRole('dialog', { name: 'Postre de Fresa' });
    }

    it('changes the photo from the camera over the large photo: the dialog stays open, and the square shows it too', async () => {
      const saving = deferred<Catalog>();
      saveProductPhotoMock.mockReturnValue(saving.promise);
      await renderAdminPage();
      const dialog = openDialog();

      choose(within(dialog).getByRole('button', { name: 'Cambiar foto de Postre de Fresa' }));

      expect(await within(dialog).findByText('Subiendo…')).toBeInTheDocument();
      await act(async () => saving.resolve(catalogWith(['fresa'], NEW_PHOTO)));

      expect(dialog).toHaveAttribute('open');
      expect(within(dialog).getByRole('img', { name: 'Foto de Postre de Fresa' })).toHaveAttribute(
        'src',
        `/photos/${NEW_PHOTO}`,
      );
      expect(within(dialog).getByText('Foto guardada')).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
      expect(squareImage('Postre de Fresa')).toHaveAttribute('src', `/photos/${NEW_PHOTO}`);
    });

    it('shows an error inside the dialog, not under the product', async () => {
      saveProductPhotoMock.mockRejectedValue(new Error('PUT failed with status 500'));
      await renderAdminPage();
      const dialog = openDialog();

      choose(within(dialog).getByRole('button', { name: 'Cambiar foto de Postre de Fresa' }));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(NOT_SAVED);
      expect(within(catalogItem('Postre de Fresa')).queryByRole('alert', { hidden: true })).toBe(
        within(dialog).getByRole('alert'),
      );
      expect(within(dialog).getByRole('img', { name: 'Foto de Postre de Fresa' })).toHaveAttribute(
        'src',
        `/photos/${OLD_PHOTO}`,
      );
    });
  });
});
