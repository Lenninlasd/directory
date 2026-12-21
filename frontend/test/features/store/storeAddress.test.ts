import { describe, expect, it } from 'vitest';
import { findStoreBusiness } from '../../../src/features/store/storeAddress.ts';
import { BUSINESS_ID, storeBusiness } from './storeFixtures.tsx';

// directory spec, "Store page address" and "Store page states"; add-store-slugs design D-2 and D-5.

const OTHER_ID = '7c1d0f35-2b8e-4e57-a1a4-5f0e3b9c6d22';
const named = storeBusiness({ storeName: 'la_esquina' });
const other = storeBusiness({ id: OTHER_ID, name: 'Otra Tienda', storeName: 'otra.tienda' });
const businesses = [other, named];

describe('findStoreBusiness', () => {
  it('finds a business by its id', () => {
    expect(findStoreBusiness(businesses, BUSINESS_ID)).toBe(named);
  });

  it('finds a business by its store name', () => {
    expect(findStoreBusiness(businesses, 'la_esquina')).toBe(named);
    expect(findStoreBusiness(businesses, 'otra.tienda')).toBe(other);
  });

  it('reads capital letters A to Z as small ones, as the store name command does', () => {
    expect(findStoreBusiness(businesses, 'La_Esquina')).toBe(named);
    expect(findStoreBusiness(businesses, 'OTRA.TIENDA')).toBe(other);
  });

  it('does not read a letter that only looks like a capital as one', () => {
    // U+212A KELVIN SIGN, which toLowerCase() would turn into an ASCII "k".
    expect(findStoreBusiness([storeBusiness({ storeName: 'kafe' })], '\u212Aafe')).toBeNull();
  });

  it('returns null for an address no business has as its id or its store name', () => {
    expect(findStoreBusiness(businesses, 'nombre_viejo')).toBeNull();
    expect(findStoreBusiness(businesses, '00000000-0000-4000-8000-000000000000')).toBeNull();
    expect(findStoreBusiness([storeBusiness()], 'la_esquina')).toBeNull();
  });

  it('never reads an id address as a store name, or a store name as an id', () => {
    expect(findStoreBusiness([storeBusiness({ storeName: null })], 'null')).toBeNull();
    expect(findStoreBusiness(businesses, BUSINESS_ID.toUpperCase())).toBeNull();
  });
});
