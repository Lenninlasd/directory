import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveClosedToday } from '../../src/api/closedToday.ts';
import { UnauthorizedError } from '../../src/api/openingHours.ts';

// Business-editing spec, "Closed today update" (add-store-open-status design D-9).
const businessId = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';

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

describe('saveClosedToday', () => {
  it.each([true, false])('puts { closedToday: %s } with the admin key as a Bearer token', async (closedToday) => {
    fetchMock.mockResolvedValue(Response.json({ closedOn: closedToday ? '2026-12-05' : null }));

    await saveClosedToday({ businessId, closedToday, adminKey: 'the-key' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`https://api.example.test/businesses/${businessId}/closed-today`, {
      method: 'PUT',
      headers: { authorization: 'Bearer the-key', 'content-type': 'application/json' },
      body: JSON.stringify({ closedToday }),
    });
  });

  it('encodes the business id in the path', async () => {
    fetchMock.mockResolvedValue(Response.json({ closedOn: null }));

    await saveClosedToday({ businessId: 'a/b', closedToday: false, adminKey: 'k' });

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.example.test/businesses/a%2Fb/closed-today');
  });

  it('returns the stored date when closing, and null when reopening', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ closedOn: '2026-12-05' }));
    fetchMock.mockResolvedValueOnce(Response.json({ closedOn: null }));

    await expect(saveClosedToday({ businessId, closedToday: true, adminKey: 'k' })).resolves.toBe('2026-12-05');
    await expect(saveClosedToday({ businessId, closedToday: false, adminKey: 'k' })).resolves.toBeNull();
  });

  it('throws UnauthorizedError on 401', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'unauthorized' }, { status: 401 }));

    await expect(saveClosedToday({ businessId, closedToday: true, adminKey: 'k' })).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it.each([400, 404, 500])('throws a plain error with the status on %i', async (status) => {
    fetchMock.mockResolvedValue(Response.json({ error: 'some_error' }, { status }));

    const failure = saveClosedToday({ businessId, closedToday: true, adminKey: 'k' });

    await expect(failure).rejects.toThrow(String(status));
    await expect(failure).rejects.not.toBeInstanceOf(UnauthorizedError);
  });

  it('throws on a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(saveClosedToday({ businessId, closedToday: true, adminKey: 'k' })).rejects.toThrow();
  });
});
