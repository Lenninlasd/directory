import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogNotFoundError, fetchCatalog, type Catalog } from '../../src/api/catalog.ts';

const BUSINESS_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';

// An invented catalog, in the shape of business-catalog spec, "Public catalog".
const catalog: Catalog = {
  currency: 'COP',
  products: [
    {
      id: '4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10',
      category: 'Bebidas',
      name: 'Limonada',
      variant: null,
      price: 8000,
      priceNote: null,
      description: null,
      photo: null,
    },
    {
      id: '9a3d5e21-7c4b-4f0e-8b6a-2d1c0f9e8a77',
      category: 'Almuerzos',
      name: 'Sopa del día',
      variant: null,
      price: null,
      priceNote: 'Precio del día',
      description: null,
      photo: null,
    },
  ],
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('fetchCatalog', () => {
  it('calls the catalog route of the business under the API base URL once', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    fetchMock.mockResolvedValue(Response.json(catalog));

    await fetchCatalog(BUSINESS_ID);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`https://api.example.test/businesses/${BUSINESS_ID}/catalog`);
  });

  it('encodes the id in the path', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    fetchMock.mockResolvedValue(Response.json(catalog));

    await fetchCatalog('a/b?c');

    expect(fetchMock).toHaveBeenCalledWith('/businesses/a%2Fb%3Fc/catalog');
  });

  it('returns the currency and the products of a 200', async () => {
    fetchMock.mockResolvedValue(Response.json(catalog));

    await expect(fetchCatalog(BUSINESS_ID)).resolves.toEqual(catalog);
  });

  it('returns an empty catalog as it comes', async () => {
    fetchMock.mockResolvedValue(Response.json({ currency: null, products: [] }));

    await expect(fetchCatalog(BUSINESS_ID)).resolves.toEqual({ currency: null, products: [] });
  });

  // directory spec, "Store page states", scenario "Not found".
  it('throws CatalogNotFoundError on a 404', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'not_found' }, { status: 404 }));

    await expect(fetchCatalog(BUSINESS_ID)).rejects.toBeInstanceOf(CatalogNotFoundError);
  });

  it('throws a plain error on any other status', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'internal_error' }, { status: 500 }));

    const error = await fetchCatalog(BUSINESS_ID).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(CatalogNotFoundError);
  });

  it('throws on a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(fetchCatalog(BUSINESS_ID)).rejects.toThrow();
  });
});
