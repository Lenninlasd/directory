import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { orderStorageKey, useOrder } from '../../../src/features/store/useOrder.ts';
import { catalogProduct } from './storeFixtures.tsx';

const BUSINESS_A = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';
const BUSINESS_B = '7c1d0f35-2b8e-4e57-a1a4-5f0e3b9c6d22';

const limonada = catalogProduct('limonada', 'Bebidas', 'Limonada');
const tinto = catalogProduct('tinto', 'Bebidas', 'Tinto', { price: 2500 });
const products = [limonada, tinto];

function renderUseOrder(businessId: string = BUSINESS_A) {
  return renderHook(() => useOrder(businessId, products));
}

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

// directory spec, "Store page order memory"; add-store-page design D-20.
describe('useOrder', () => {
  it('keeps the order under alameda.order.v1.{businessId}', () => {
    expect(orderStorageKey(BUSINESS_A)).toBe(`alameda.order.v1.${BUSINESS_A}`);
  });

  // add-store-slugs design D-5: at /store/{name} the id is known only once the business list arrives.
  it('reads and writes nothing while the business id is unknown, then starts from the order kept for it', () => {
    sessionStorage.setItem(orderStorageKey(BUSINESS_A), '{"limonada":2}');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');

    const { result, rerender } = renderHook(({ businessId }) => useOrder(businessId, products), {
      initialProps: { businessId: null as string | null },
    });
    expect(result.current.order).toEqual({});
    expect(removeItem).not.toHaveBeenCalled();

    rerender({ businessId: BUSINESS_A });

    expect(result.current.order).toEqual({ limonada: 2 });
    expect(sessionStorage.getItem(orderStorageKey(BUSINESS_A))).toBe('{"limonada":2}');
  });

  it('starts empty, with nothing stored', () => {
    const { result } = renderUseOrder();

    expect(result.current.order).toEqual({});
    expect(result.current.lines).toEqual([]);
    expect(result.current.hasChanged).toBe(false);
  });

  it('starts from the order the tab keeps for that business, with its lines in catalog order', () => {
    sessionStorage.setItem(orderStorageKey(BUSINESS_A), '{"tinto":1,"limonada":2}');

    const { result } = renderUseOrder();

    expect(result.current.order).toEqual({ tinto: 1, limonada: 2 });
    expect(result.current.lines.map((line) => line.product.id)).toEqual(['limonada', 'tinto']);
    expect(result.current.summary).toEqual({ count: 3, total: 18500, hasUnpriced: false });
  });

  it('writes the order on every change', () => {
    const { result } = renderUseOrder();

    act(() => result.current.add('limonada'));
    expect(sessionStorage.getItem(orderStorageKey(BUSINESS_A))).toBe('{"limonada":1}');

    act(() => result.current.add('limonada'));
    act(() => result.current.add('tinto'));
    expect(JSON.parse(sessionStorage.getItem(orderStorageKey(BUSINESS_A)) ?? '')).toEqual({ limonada: 2, tinto: 1 });
    expect(result.current.hasChanged).toBe(true);

    act(() => result.current.remove('limonada'));
    act(() => result.current.removeLine('tinto'));
    expect(sessionStorage.getItem(orderStorageKey(BUSINESS_A))).toBe('{"limonada":1}');
  });

  it('removes the key once the order is empty', () => {
    sessionStorage.setItem(orderStorageKey(BUSINESS_A), '{"limonada":1,"tinto":1}');
    const { result } = renderUseOrder();

    act(() => result.current.clear());

    expect(result.current.order).toEqual({});
    expect(sessionStorage.getItem(orderStorageKey(BUSINESS_A))).toBeNull();
  });

  it('keeps two businesses apart', () => {
    const first = renderUseOrder(BUSINESS_A);
    act(() => first.result.current.add('limonada'));
    first.unmount();

    const second = renderUseOrder(BUSINESS_B);
    expect(second.result.current.order).toEqual({});
    act(() => second.result.current.add('tinto'));
    second.unmount();

    expect(renderUseOrder(BUSINESS_A).result.current.order).toEqual({ limonada: 1 });
    expect(sessionStorage.getItem(orderStorageKey(BUSINESS_B))).toBe('{"tinto":1}');
  });

  it('ignores an invalid saved value', () => {
    sessionStorage.setItem(orderStorageKey(BUSINESS_A), '{"limonada":"dos"}');

    const { result } = renderUseOrder();

    expect(result.current.order).toEqual({});
  });

  it('keeps working in memory when the browser refuses the storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const { result } = renderUseOrder();

    act(() => result.current.add('limonada'));
    act(() => result.current.add('limonada'));

    expect(result.current.order).toEqual({ limonada: 2 });
    expect(result.current.summary.count).toBe(2);
  });
});
