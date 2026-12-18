import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Catalog } from '../../../src/api/catalog.ts';
import { CatalogChangedError, saveProductPhoto, uploadPhoto } from '../../../src/api/productPhoto.ts';
import { catalogQueryKey } from '../../../src/features/store/queryKeys.ts';
import { useSaveProductPhoto } from '../../../src/features/store/useProductPhotoMutation.ts';
import { createQueryClient } from '../../../src/queryClient.ts';
import { BUSINESS_ID, catalogProduct } from './storeFixtures.tsx';

// Keep the real CatalogChangedError, so the hook can recognize it.
vi.mock('../../../src/api/productPhoto.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/productPhoto.ts')>()),
  uploadPhoto: vi.fn(),
  saveProductPhoto: vi.fn(),
}));

const uploadPhotoMock = vi.mocked(uploadPhoto);
const saveProductPhotoMock = vi.mocked(saveProductPhoto);

const PHOTO = `${'f'.repeat(64)}.jpg`;
const photo = new Blob(['prepared'], { type: 'image/jpeg' });
const before: Catalog = { currency: 'COP', products: [catalogProduct('fresa', 'Postres', 'Postre de Fresa')] };
const after: Catalog = {
  currency: 'COP',
  products: [catalogProduct('fresa', 'Postres', 'Postre de Fresa', { photo: PHOTO })],
};

function renderUseSaveProductPhoto() {
  const queryClient = createQueryClient();
  queryClient.setQueryData(catalogQueryKey(BUSINESS_ID), before);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, ...renderHook(() => useSaveProductPhoto(BUSINESS_ID), { wrapper }) };
}

afterEach(() => {
  uploadPhotoMock.mockReset();
  saveProductPhotoMock.mockReset();
});

// business-editing spec, "Product photo control"; add-product-photos design D-21, D-27.
describe('useSaveProductPhoto', () => {
  it('stores the photo, gives its name to the products, and puts the returned catalog in the cache', async () => {
    uploadPhotoMock.mockResolvedValue(PHOTO);
    saveProductPhotoMock.mockResolvedValue(after);
    const { queryClient, result } = renderUseSaveProductPhoto();

    await act(() => result.current.mutateAsync({ photo, productIds: ['fresa'], adminKey: 'the-key' }));

    expect(uploadPhotoMock).toHaveBeenCalledWith({ photo, adminKey: 'the-key' });
    expect(saveProductPhotoMock).toHaveBeenCalledWith({
      businessId: BUSINESS_ID,
      productIds: ['fresa'],
      photo: PHOTO,
      adminKey: 'the-key',
    });
    expect(queryClient.getQueryData(catalogQueryKey(BUSINESS_ID))).toEqual(after);
  });

  it('does not give a name to the products when the photo could not be stored', async () => {
    uploadPhotoMock.mockRejectedValue(new Error('POST /photos failed with status 500'));
    const { queryClient, result } = renderUseSaveProductPhoto();

    await act(async () => {
      await expect(result.current.mutateAsync({ photo, productIds: ['fresa'], adminKey: 'k' })).rejects.toThrow();
    });

    expect(saveProductPhotoMock).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(catalogQueryKey(BUSINESS_ID))).toEqual(before);
  });

  it('marks the catalog for loading again when it was published again', async () => {
    uploadPhotoMock.mockResolvedValue(PHOTO);
    saveProductPhotoMock.mockRejectedValue(new CatalogChangedError());
    const { queryClient, result } = renderUseSaveProductPhoto();

    await act(async () => {
      await expect(result.current.mutateAsync({ photo, productIds: ['fresa'], adminKey: 'k' })).rejects.toBeInstanceOf(
        CatalogChangedError,
      );
    });

    expect(queryClient.getQueryState(catalogQueryKey(BUSINESS_ID))?.isInvalidated).toBe(true);
  });

  it('leaves the catalog as it is on any other failure', async () => {
    uploadPhotoMock.mockResolvedValue(PHOTO);
    saveProductPhotoMock.mockRejectedValue(new Error('PUT failed with status 500'));
    const { queryClient, result } = renderUseSaveProductPhoto();

    await act(async () => {
      await expect(result.current.mutateAsync({ photo, productIds: ['fresa'], adminKey: 'k' })).rejects.toThrow();
    });

    expect(queryClient.getQueryState(catalogQueryKey(BUSINESS_ID))?.isInvalidated).toBe(false);
    expect(queryClient.getQueryData(catalogQueryKey(BUSINESS_ID))).toEqual(before);
  });
});
