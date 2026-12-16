import type { ReactNode } from 'react';
import { QueryClientProvider, useQuery, type QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveClosedToday } from '../../../src/api/closedToday.ts';
import { BUSINESSES_QUERY_KEY } from '../../../src/features/businesses/queryKeys.ts';
import { useSaveClosedToday } from '../../../src/features/businesses/useClosedTodayMutation.ts';
import { createQueryClient } from '../../../src/queryClient.ts';

// Business-editing spec, "Closed today control" (add-store-open-status design D-9).
vi.mock('../../../src/api/closedToday.ts', () => ({ saveClosedToday: vi.fn() }));

const saveMock = vi.mocked(saveClosedToday);

const input = { businessId: 'b1', closedToday: true, adminKey: 'k' };

function wrapperFor(queryClient: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

afterEach(() => {
  saveMock.mockReset();
});

describe('useSaveClosedToday', () => {
  it('invalidates the businesses query after a save, so the list loads again', async () => {
    saveMock.mockResolvedValue('2026-12-05');
    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useSaveClosedToday(), { wrapper: wrapperFor(queryClient) });

    act(() => result.current.mutate(input));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(saveMock).toHaveBeenCalledWith(input, expect.anything());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: BUSINESSES_QUERY_KEY });
  });

  it('stays pending until the list has been loaded again', async () => {
    saveMock.mockResolvedValue('2026-12-05');
    let finishReload: (businesses: never[]) => void = () => undefined;
    const fetchList = vi
      .fn<() => Promise<never[]>>()
      .mockResolvedValueOnce([])
      .mockImplementationOnce(() => new Promise((resolve) => (finishReload = resolve)));
    const { result } = renderHook(
      () => ({
        list: useQuery({ queryKey: BUSINESSES_QUERY_KEY, queryFn: fetchList }),
        saving: useSaveClosedToday(),
      }),
      { wrapper: wrapperFor(createQueryClient()) },
    );
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));

    act(() => result.current.saving.mutate(input));

    await waitFor(() => expect(fetchList).toHaveBeenCalledTimes(2));
    expect(result.current.saving.isPending).toBe(true);
    act(() => finishReload([]));
    await waitFor(() => expect(result.current.saving.isSuccess).toBe(true));
  });

  it('does not retry a failure and does not invalidate the list', async () => {
    saveMock.mockRejectedValue(new Error('500'));
    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useSaveClosedToday(), { wrapper: wrapperFor(queryClient) });

    act(() => result.current.mutate(input));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
