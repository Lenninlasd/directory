import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catalog } from '../../src/api/catalog.ts';
import { UnauthorizedError } from '../../src/api/openingHours.ts';
import { CatalogChangedError, saveProductPhoto, uploadPhoto } from '../../src/api/productPhoto.ts';

// business-catalog spec, "Photo upload" and "Product photo update"; add-product-photos design D-21.
const businessId = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';
const productIds = ['4f1c2b7e-0a7d-4c55-9d1e-6b2f8e3a9c10', '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'];
const PHOTO = `${'e'.repeat(64)}.jpg`;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('uploadPhoto', () => {
  const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' });

  it('posts the bytes to /photos on the site itself, with the admin key and the JPEG type, and returns the name', async () => {
    fetchMock.mockResolvedValue(Response.json({ photo: PHOTO }, { status: 201 }));

    await expect(uploadPhoto({ photo, adminKey: 'the-key' })).resolves.toBe(PHOTO);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/photos', {
      method: 'POST',
      headers: { authorization: 'Bearer the-key', 'content-type': 'image/jpeg' },
      body: photo,
    });
  });

  it('throws UnauthorizedError on 401', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'unauthorized' }, { status: 401 }));

    await expect(uploadPhoto({ photo, adminKey: 'wrong' })).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it.each([400, 404, 500])('throws a plain error with the status on %i', async (status) => {
    fetchMock.mockResolvedValue(new Response(null, { status }));

    const error = await uploadPhoto({ photo, adminKey: 'k' }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(UnauthorizedError);
    expect((error as Error).message).toContain(String(status));
  });
});

describe('saveProductPhoto', () => {
  const catalog: Catalog = {
    currency: 'COP',
    products: [
      {
        id: productIds[0] ?? '',
        category: 'Postres',
        name: 'Napoleón',
        variant: '1 Libra',
        price: 30000,
        priceNote: null,
        description: null,
        photo: PHOTO,
      },
    ],
  };

  it('puts the product ids and the photo with the admin key, and returns the catalog', async () => {
    fetchMock.mockResolvedValue(Response.json(catalog));

    await expect(saveProductPhoto({ businessId, productIds, photo: PHOTO, adminKey: 'the-key' })).resolves.toEqual(
      catalog,
    );

    expect(fetchMock).toHaveBeenCalledWith(`https://api.example.test/businesses/${businessId}/catalog/photo`, {
      method: 'PUT',
      headers: { authorization: 'Bearer the-key', 'content-type': 'application/json' },
      body: JSON.stringify({ productIds, photo: PHOTO }),
    });
  });

  it('encodes the business id in the path', async () => {
    fetchMock.mockResolvedValue(Response.json(catalog));

    await saveProductPhoto({ businessId: 'a/b', productIds, photo: PHOTO, adminKey: 'k' });

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.example.test/businesses/a%2Fb/catalog/photo');
  });

  it('throws UnauthorizedError on 401', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'unauthorized' }, { status: 401 }));

    await expect(saveProductPhoto({ businessId, productIds, photo: PHOTO, adminKey: 'k' })).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('throws CatalogChangedError on 409 catalog_changed', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'catalog_changed' }, { status: 409 }));

    await expect(saveProductPhoto({ businessId, productIds, photo: PHOTO, adminKey: 'k' })).rejects.toBeInstanceOf(
      CatalogChangedError,
    );
  });

  it.each([
    [400, 'invalid_photo'],
    [404, 'not_found'],
    [409, 'promoted_catalog'],
    [500, 'internal_error'],
  ])('throws a plain error with the status on %i %s', async (status, code) => {
    fetchMock.mockResolvedValue(Response.json({ error: code }, { status }));

    const error = await saveProductPhoto({ businessId, productIds, photo: PHOTO, adminKey: 'k' }).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(UnauthorizedError);
    expect(error).not.toBeInstanceOf(CatalogChangedError);
    expect((error as Error).message).toContain(String(status));
  });
});
