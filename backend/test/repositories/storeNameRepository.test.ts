import { describe, expect, it } from 'vitest';
import type { Execute } from '../../src/db/database.ts';
import {
  findStoreNameBusiness,
  findStoreNameHolder,
  removeStoreName,
  writeStoreName,
} from '../../src/repositories/storeNameRepository.ts';

// business-catalog spec, "Store name command"; add-store-slugs design D-4. Invented businesses only.

interface RecordedCall {
  sql: string;
  parameters: Record<string, string> | undefined;
}

function fakeExecute(records: Record<string, unknown>[] = []): { execute: Execute; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const execute: Execute = async (sql, parameters) => {
    calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), parameters });
    return records;
  };
  return { execute, calls };
}

const ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';

describe('findStoreNameBusiness', () => {
  it('reads the active business with that place id, as a named parameter', async () => {
    const { execute, calls } = fakeExecute();

    await findStoreNameBusiness(execute, 'EXAMPLE_PLACE_ID');

    expect(calls[0]?.parameters).toEqual({ googlePlaceId: 'EXAMPLE_PLACE_ID' });
    expect(calls[0]?.sql).toContain('google_place_id = :googlePlaceId');
    expect(calls[0]?.sql).toMatch(/is_active = true/);
    expect(calls[0]?.sql).not.toContain('EXAMPLE_PLACE_ID');
  });

  it('gives its id, name, store name, and whether it has a published catalog', async () => {
    const { execute } = fakeExecute([{ id: ID, name: 'Panadería Ejemplo', store_name: 'pan_ejemplo', has_catalog: true }]);

    expect(await findStoreNameBusiness(execute, 'EXAMPLE_PLACE_ID')).toEqual({
      id: ID,
      name: 'Panadería Ejemplo',
      storeName: 'pan_ejemplo',
      hasCatalog: true,
    });
  });

  it('decides the catalog as the business list does, from published products', async () => {
    const { execute, calls } = fakeExecute();

    await findStoreNameBusiness(execute, 'EXAMPLE_PLACE_ID');

    expect(calls[0]?.sql).toContain('EXISTS (SELECT 1 FROM products WHERE products.business_id = businesses.id)');
  });

  it('returns null when no active business has the place id', async () => {
    const { execute } = fakeExecute([]);

    expect(await findStoreNameBusiness(execute, 'EXAMPLE_PLACE_ID')).toBeNull();
  });

  it('fails clearly on an unexpected record, without its value', async () => {
    const { execute } = fakeExecute([{ id: ID, name: 'Panadería Ejemplo', store_name: 7, has_catalog: true }]);

    await expect(findStoreNameBusiness(execute, 'EXAMPLE_PLACE_ID')).rejects.toThrow(/store_name/);
  });
});

describe('findStoreNameHolder', () => {
  it('looks among every business, active or not, with the name as a named parameter', async () => {
    const { execute, calls } = fakeExecute();

    await findStoreNameHolder(execute, 'pan_ejemplo');

    expect(calls[0]?.parameters).toEqual({ storeName: 'pan_ejemplo' });
    expect(calls[0]?.sql).toContain('store_name = :storeName');
    expect(calls[0]?.sql).not.toContain('is_active');
  });

  it('gives the id and the name of the business that has it, or null', async () => {
    expect(await findStoreNameHolder(fakeExecute([{ id: ID, name: 'Otra Panadería' }]).execute, 'x')).toEqual({
      id: ID,
      name: 'Otra Panadería',
    });
    expect(await findStoreNameHolder(fakeExecute([]).execute, 'x')).toBeNull();
  });
});

describe('writeStoreName and removeStoreName', () => {
  it('write the name of one active business, both values as named parameters', async () => {
    const { execute, calls } = fakeExecute([{ id: ID }]);

    expect(await writeStoreName(execute, ID, 'pan_ejemplo')).toBe(true);

    expect(calls[0]?.parameters).toEqual({ id: ID, storeName: 'pan_ejemplo' });
    expect(calls[0]?.sql).toMatch(/^UPDATE businesses SET store_name = :storeName WHERE id = CAST\(:id AS uuid\) AND is_active = true/);
  });

  it('remove the name of one active business', async () => {
    const { execute, calls } = fakeExecute([{ id: ID }]);

    expect(await removeStoreName(execute, ID)).toBe(true);

    expect(calls[0]?.parameters).toEqual({ id: ID });
    expect(calls[0]?.sql).toMatch(/^UPDATE businesses SET store_name = NULL WHERE id = CAST\(:id AS uuid\) AND is_active = true/);
  });

  it('return false when the business is no longer active, so nothing was written', async () => {
    expect(await writeStoreName(fakeExecute([]).execute, ID, 'pan_ejemplo')).toBe(false);
    expect(await removeStoreName(fakeExecute([]).execute, ID)).toBe(false);
  });
});
