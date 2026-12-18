import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogNotFoundError, fetchCatalog, type Catalog } from '../../../src/api/catalog.ts';
import { catalogQueryKey } from '../../../src/features/store/queryKeys.ts';
import { isBusinessId, useCatalog } from '../../../src/features/store/useCatalog.ts';
import { createQueryClient } from '../../../src/queryClient.ts';

// Keep the real CatalogNotFoundError, so the hook can recognize it.
vi.mock('../../../src/api/catalog.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/catalog.ts')>()),
  fetchCatalog: vi.fn(),
}));

const fetchCatalogMock = vi.mocked(fetchCatalog);

const BUSINESS_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';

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
  ],
};

function renderUseCatalog(businessId: string) {
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useCatalog(businessId), { wrapper });
}

afterEach(() => {
  fetchCatalogMock.mockReset();
  vi.useRealTimers();
});

describe('catalogQueryKey', () => {
  it('is stable and different per business', () => {
    expect(catalogQueryKey(BUSINESS_ID)).toEqual(catalogQueryKey(BUSINESS_ID));
    expect(catalogQueryKey(BUSINESS_ID)).not.toEqual(catalogQueryKey('7c1d0f35-2b8e-4e57-a1a4-5f0e3b9c6d22'));
  });
});

describe('isBusinessId', () => {
  it.each([BUSINESS_ID, BUSINESS_ID.toUpperCase()])('accepts the UUID %s', (id) => {
    expect(isBusinessId(id)).toBe(true);
  });

  it.each(['abc', '', `${BUSINESS_ID}x`, '0b9f6c1e6d0a4c439f433a6c1d2e8a10'])('refuses %j', (id) => {
    expect(isBusinessId(id)).toBe(false);
  });
});

describe('useCatalog', () => {
  it('returns the catalog of the business', async () => {
    fetchCatalogMock.mockResolvedValue(catalog);

    const { result } = renderUseCatalog(BUSINESS_ID);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(catalog);
    expect(fetchCatalogMock).toHaveBeenCalledWith(BUSINESS_ID);
  });

  // directory spec, "Store page states", scenario "Not found": shown at once, with no automatic retry.
  it('ends in error after one call when the business is not found', async () => {
    vi.useFakeTimers();
    fetchCatalogMock.mockRejectedValue(new CatalogNotFoundError());

    const { result } = renderUseCatalog(BUSINESS_ID);
    await act(() => vi.advanceTimersByTimeAsync(50));

    expect(result.current.isError).toBe(true);
    expect(result.current.error).toBeInstanceOf(CatalogNotFoundError);

    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(fetchCatalogMock).toHaveBeenCalledTimes(1);
  });

  // directory spec, "Store page states": a load is retried like the directory's list.
  it('retries any other failure 2 times, 1 second apart, then reports an error', async () => {
    vi.useFakeTimers();
    fetchCatalogMock.mockRejectedValue(new Error('GET failed with status 500'));

    const { result } = renderUseCatalog(BUSINESS_ID);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(fetchCatalogMock).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(fetchCatalogMock).toHaveBeenCalledTimes(2);
    expect(result.current.isError).toBe(false);

    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(fetchCatalogMock).toHaveBeenCalledTimes(3);
    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(result.current.isError).toBe(true);

    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(fetchCatalogMock).toHaveBeenCalledTimes(3);
  });

  it('does not run for an id that is not a UUID', async () => {
    vi.useFakeTimers();

    const { result } = renderUseCatalog('abc');
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(fetchCatalogMock).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe('idle');
  });
});
