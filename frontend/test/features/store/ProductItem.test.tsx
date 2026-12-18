import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBusinesses } from '../../../src/api/businesses.ts';
import { fetchCatalog, type Catalog } from '../../../src/api/catalog.ts';
import { catalogProduct, renderStorePage, SATURDAY, storeBusiness, storeCatalog } from './storeFixtures.tsx';

vi.mock('../../../src/api/businesses.ts', () => ({ fetchBusinesses: vi.fn() }));
vi.mock('../../../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(),
}));

const fetchBusinessesMock = vi.mocked(fetchBusinesses);
const fetchCatalogMock = vi.mocked(fetchCatalog);

const LIMONADA_PHOTO = `${'a'.repeat(64)}.jpg`;
const MORA_PHOTO = `${'b'.repeat(64)}.webp`;

/** The fixture catalog with a photo on "Limonada" and on the "Mora" size of "Jugo natural". */
const catalogWithPhotos: Catalog = {
  currency: 'COP',
  products: [
    catalogProduct('limonada', 'Bebidas / Frías', 'Limonada', { photo: LIMONADA_PHOTO }),
    catalogProduct('lulo', 'Bebidas / Frías', 'Jugo natural', { variant: 'Lulo', price: 7500 }),
    catalogProduct('mora', 'Bebidas / Frías', 'Jugo natural', { variant: 'Mora', price: 7000, photo: MORA_PHOTO }),
    catalogProduct('sopa', null, 'Sopa del día', { price: null }),
  ],
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SATURDAY);
  fetchBusinessesMock.mockResolvedValue([storeBusiness()]);
});

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
  fetchBusinessesMock.mockReset();
  fetchCatalogMock.mockReset();
});

async function renderCatalog(catalog: Catalog): Promise<void> {
  fetchCatalogMock.mockResolvedValue(catalog);
  renderStorePage();
  await screen.findByRole('heading', { level: 1, name: 'Panadería La Esquina' });
}

/** The catalog item of a product, found by its name: the row of a product alone, or the one of a product with sizes. */
function catalogItem(productName: string): HTMLElement {
  const item = screen.getByText(productName).closest('li');
  expect(item).not.toBeNull();
  return item as HTMLElement;
}

function imagesIn(element: HTMLElement): HTMLImageElement[] {
  return Array.from(element.querySelectorAll('img'));
}

// directory spec, "Store page product photos"; add-product-photos design D-15, D-19.
describe('ProductItem photos', () => {
  it('shows the photo of a product, cropped to its square', async () => {
    await renderCatalog(catalogWithPhotos);

    const [image, ...others] = imagesIn(catalogItem('Limonada'));
    expect(others).toHaveLength(0);
    expect(image).toHaveAttribute('src', `/photos/${LIMONADA_PHOTO}`);
    expect(image).toHaveClass('object-cover');
  });

  it('shows the initial of a product without a photo, hidden from assistive technology', async () => {
    await renderCatalog(catalogWithPhotos);

    const item = catalogItem('Sopa del día');
    expect(imagesIn(item)).toHaveLength(0);
    expect(within(item).getByText('S')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows one square for the sizes of a product, with the first photo among them', async () => {
    await renderCatalog(catalogWithPhotos);

    const item = catalogItem('Jugo natural');
    const images = imagesIn(item);
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute('src', `/photos/${MORA_PHOTO}`);
    expect(within(item).getByText('Lulo')).toBeInTheDocument();
    expect(within(item).getByText('Mora')).toBeInTheDocument();
  });

  it('shows no square and no image for a catalog with no photos', async () => {
    await renderCatalog(storeCatalog);

    expect(document.querySelectorAll('img')).toHaveLength(0);
    expect(within(catalogItem('Limonada')).queryByText('L')).not.toBeInTheDocument();
    expect(within(catalogItem('Sopa del día')).queryByText('S')).not.toBeInTheDocument();
  });

  it('loads the images lazily, with a fixed size so the page does not move when one arrives', async () => {
    await renderCatalog(catalogWithPhotos);

    const images = document.querySelectorAll('img');
    expect(images).toHaveLength(2);
    for (const image of images) {
      expect(image).toHaveAttribute('loading', 'lazy');
      expect(image).toHaveAttribute('width', '112');
      expect(image).toHaveAttribute('height', '112');
    }
  });

  it('shows the initial in place of a photo that fails to load, and keeps the rest of the row', async () => {
    await renderCatalog(catalogWithPhotos);
    const item = catalogItem('Limonada');

    const [image] = imagesIn(item);
    fireEvent.error(image as HTMLImageElement);

    expect(imagesIn(item)).toHaveLength(0);
    expect(within(item).getByText('L')).toHaveAttribute('aria-hidden', 'true');
    expect(within(item).getByRole('button', { name: 'Agregar Limonada' })).toBeInTheDocument();
    // The other photos are not affected.
    expect(imagesIn(catalogItem('Jugo natural'))).toHaveLength(1);
  });
});
