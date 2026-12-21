import { describe, expect, it } from 'vitest';
import type { Execute } from '../../src/db/database.ts';
import { findBusiness, findCardRows, listBusinesses } from '../../src/repositories/assistantRepository.ts';

// directory-assistant spec, "Tool search_businesses", "Tool get_business", and "Grounded citations"; add-directory-
// assistant design D-17 and D-19.
// Every business here is invented.

interface RecordedCall {
  sql: string;
  parameters: Record<string, string>;
}

/** An `Execute` that records each call, with the SQL on one line, and always answers with the same records. */
function fakeExecute(records: Record<string, unknown>[] = []): { execute: Execute; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const execute: Execute = async (sql, parameters = {}) => {
    calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), parameters });
    return records;
  };
  return { execute, calls };
}

const ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';

const record = {
  id: ID,
  name: 'Barbería Norte',
  category: 'Barbería',
  location_summary: 'Local 4',
  has_physical_store: true,
  description: 'Cortes y afeitado.',
  opening_hours: '[{"dayOfWeek":1,"opens":"08:00","closes":"18:00"}]',
  closed_on: null,
};

const match = {
  id: ID,
  name: 'Barbería Norte',
  category: 'Barbería',
  locationSummary: 'Local 4',
  hasPhysicalStore: true,
  description: 'Cortes y afeitado.',
  openingHours: '[{"dayOfWeek":1,"opens":"08:00","closes":"18:00"}]',
  closedOn: null,
};

/** The names of the columns a statement returns. */
function columns(sql: string | undefined): string[] {
  const selected = (sql ?? '').slice(0, (sql ?? '').indexOf(' FROM businesses'));
  return [...selected.matchAll(/ AS (\w+)(?=,|$)/g)].map((found) => found[1] ?? '').sort();
}

describe('listBusinesses', () => {
  it('reads the active businesses, with the columns the tool needs and no private one', async () => {
    const { execute, calls } = fakeExecute();

    await listBusinesses(execute, '');

    expect(calls).toHaveLength(1);
    expect(calls[0]?.sql).toContain('WHERE business.is_active = true');
    expect(columns(calls[0]?.sql)).toEqual([
      'category',
      'closed_on',
      'created_at',
      'description',
      'has_physical_store',
      'id',
      'location_summary',
      'name',
      'opening_hours',
    ]);
  });

  it('matches the category in SQL, without case, accents, or surrounding spaces', async () => {
    const { execute, calls } = fakeExecute();

    await listBusinesses(execute, ' barberia ');

    expect(calls[0]?.parameters).toEqual({ category: 'barberia' });
    expect(calls[0]?.sql).toContain(
      "(:category = '' OR lower(unaccent(btrim(business.category))) = lower(unaccent(btrim(:category))))",
    );
  });

  it('maps each record', async () => {
    const { execute } = fakeExecute([{ ...record, created_at: '2026-10-01T12:30:45.123Z' }]);

    expect(await listBusinesses(execute, '')).toEqual([{ ...match, createdAt: new Date('2026-10-01T12:30:45.123Z') }]);
  });
});

describe('findBusiness', () => {
  it('reads one active business by its id, sent as a parameter', async () => {
    const { execute, calls } = fakeExecute([{ ...record, has_catalog: true }]);

    expect(await findBusiness(execute, ID)).toEqual({ ...match, hasCatalog: true });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.sql).toContain('WHERE business.id = CAST(:id AS uuid) AND business.is_active = true');
    expect(calls[0]?.parameters).toEqual({ id: ID });
    expect(columns(calls[0]?.sql)).toEqual([
      'category',
      'closed_on',
      'description',
      'has_catalog',
      'has_physical_store',
      'id',
      'location_summary',
      'name',
      'opening_hours',
    ]);
  });

  it('counts only published products as a catalog, as the business list does', async () => {
    const { execute, calls } = fakeExecute();

    await findBusiness(execute, ID);

    expect(calls[0]?.sql).toContain(
      'EXISTS (SELECT 1 FROM products WHERE products.business_id = business.id) AS has_catalog',
    );
  });

  it('gives null when no active business has that id', async () => {
    const { execute } = fakeExecute([]);

    expect(await findBusiness(execute, ID)).toBeNull();
  });
});

describe('findCardRows', () => {
  const OTHER_ID = '5d2f3b7a-91c4-4e0d-8a6b-7f1e2c3d4b50';

  const cardRecord = {
    ...record,
    whatsapp_number: '+57 (300) 123-4567',
    created_at: '2026-10-01T12:30:45.123Z',
    website_url: null,
    maps_url: null,
    instagram_url: null,
    has_catalog: true,
    store_name: 'barberia.norte',
  };

  it('reads the active businesses with one named parameter per id', async () => {
    const { execute, calls } = fakeExecute();

    await findCardRows(execute, [ID, OTHER_ID]);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.sql).toContain('WHERE is_active = true AND id IN (CAST(:id0 AS uuid), CAST(:id1 AS uuid))');
    expect(calls[0]?.parameters).toEqual({ id0: ID, id1: OTHER_ID });
  });

  it('never puts an id into the SQL text', async () => {
    const { execute, calls } = fakeExecute();

    await findCardRows(execute, [ID]);

    expect(calls[0]?.sql).not.toContain(ID);
  });

  it('reads the columns of the business list, and no private one', async () => {
    const { execute, calls } = fakeExecute();

    await findCardRows(execute, [ID]);

    expect(columns(calls[0]?.sql)).toEqual([
      'category',
      'closed_on',
      'created_at',
      'description',
      'has_catalog',
      'has_physical_store',
      'id',
      'instagram_url',
      'location_summary',
      'maps_url',
      'name',
      'opening_hours',
      'store_name',
      'website_url',
      'whatsapp_number',
    ]);
  });

  it('gives the rows as stored, for the rules of the business list to validate', async () => {
    const { execute } = fakeExecute([cardRecord]);

    expect(await findCardRows(execute, [ID])).toEqual([
      {
        ...match,
        whatsappNumber: '+57 (300) 123-4567',
        createdAt: new Date('2026-10-01T12:30:45.123Z'),
        websiteUrl: null,
        mapsUrl: null,
        instagramUrl: null,
        hasCatalog: true,
        storeName: 'barberia.norte',
      },
    ]);
  });

  it('reads nothing without ids, since PostgreSQL refuses an empty IN list', async () => {
    const { execute, calls } = fakeExecute();

    expect(await findCardRows(execute, [])).toEqual([]);
    expect(calls).toEqual([]);
  });
});
