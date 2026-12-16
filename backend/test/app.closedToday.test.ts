import { inspect } from 'node:util';
import serverless from 'serverless-http';
import { describe, expect, it, vi } from 'vitest';
import { createApp, type EditingDependencies } from '../src/app.ts';
import { saveBusinessClosedToday, type UpdateClosedOn } from '../src/services/closedTodayService.ts';

const BUSINESS_ID = '0b9d6f3e-6a2c-4c8e-9a51-3f0e2d7c1b4a';
const ADMIN_KEY = 'correct-admin-key-for-tests';
const PATH = `/businesses/${BUSINESS_ID}/closed-today`;
const ROUTE = 'PUT /businesses/{id}/closed-today';
// Sunday 2026-12-06 at 21:30 in Colombia, already Monday 2026-12-07 in UTC.
const NOW = new Date('2026-12-07T02:30:00Z');

/**
 * The app with the real service and a fake repository, so the route is tested from the request to the write.
 * `found` false makes the repository find no active business.
 */
function fakes({ found = true, readAdminKey }: { found?: boolean; readAdminKey?: EditingDependencies['readAdminKey'] } = {}) {
  const updateClosedOn = vi.fn<UpdateClosedOn>(async (_id, closedOn) => (found ? { closedOn } : null));
  const editing = {
    readAdminKey: readAdminKey ?? (async () => ADMIN_KEY),
    interpretBusinessOpeningHours: vi.fn<EditingDependencies['interpretBusinessOpeningHours']>(),
    saveBusinessOpeningHours: vi.fn<EditingDependencies['saveBusinessOpeningHours']>(),
    saveBusinessClosedToday: (input: Parameters<EditingDependencies['saveBusinessClosedToday']>[0]) =>
      saveBusinessClosedToday(input, { updateClosedOn, now: () => NOW }),
    logRequest: vi.fn<EditingDependencies['logRequest']>(),
  };
  const logError = vi.fn<(error: unknown) => void>();
  const handler = serverless(createApp({ listBusinesses: async () => [], logError, editing }));
  return { editing, updateClosedOn, logError, handler };
}

interface CallOptions {
  path?: string;
  body?: string;
  authorization?: string | null;
}

/** Calls the route through an API Gateway HTTP API event (payload format 2.0), as the Lambda does. */
async function send(
  handler: ReturnType<typeof serverless>,
  { path = PATH, body = '{"closedToday":true}', authorization = `Bearer ${ADMIN_KEY}` }: CallOptions = {},
) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'user-agent': 'test-agent' };
  if (authorization !== null) {
    headers.authorization = authorization;
  }
  const event = {
    version: '2.0',
    routeKey: `PUT ${path}`,
    rawPath: path,
    rawQueryString: '',
    headers,
    body,
    isBase64Encoded: false,
    requestContext: { http: { method: 'PUT', path, protocol: 'HTTP/1.1', sourceIp: '203.0.113.7', userAgent: 'test-agent' } },
  };
  const response = (await handler(event, {})) as { statusCode: number; body: string };
  return { status: response.statusCode, body: response.body };
}

// business-editing spec, "Closed today update".
describe('PUT /businesses/{id}/closed-today', () => {
  it('answers 200 with the date in Colombia when closing for today (scenario "Closing for today")', async () => {
    const app = fakes();

    const response = await send(app.handler, { body: '{"closedToday":true}' });

    expect(response).toEqual({ status: 200, body: '{"closedOn":"2026-12-06"}' });
    expect(app.updateClosedOn).toHaveBeenCalledExactlyOnceWith(BUSINESS_ID, '2026-12-06');
  });

  it('answers 200 with a null date when reopening (scenario "Reopening")', async () => {
    const app = fakes();

    const response = await send(app.handler, { body: '{"closedToday":false}' });

    expect(response).toEqual({ status: 200, body: '{"closedOn":null}' });
    expect(app.updateClosedOn).toHaveBeenCalledExactlyOnceWith(BUSINESS_ID, null);
  });

  it.each([
    ['a body that is not JSON', '{"closedToday":'],
    ['a body with no closedToday', '{}'],
    ['the string "true"', '{"closedToday":"true"}'],
    ['the number 1', '{"closedToday":1}'],
    ['null', '{"closedToday":null}'],
    ['another field', '{"closedToday":true,"until":"2026-12-08"}'],
    ['a list', '[true]'],
  ])('answers 400 invalid_closed_today for %s, and writes nothing (scenario "An invalid body")', async (_case, body) => {
    const app = fakes();

    expect(await send(app.handler, { body })).toEqual({ status: 400, body: '{"error":"invalid_closed_today"}' });
    expect(app.updateClosedOn).not.toHaveBeenCalled();
  });

  it.each([
    ['no Authorization header', null],
    ['a wrong key', 'Bearer wrong-key'],
  ])('answers 401 unauthorized for %s, and writes nothing (scenario "Key and business")', async (_case, authorization) => {
    const app = fakes();

    expect(await send(app.handler, { authorization })).toEqual({ status: 401, body: '{"error":"unauthorized"}' });
    expect(app.updateClosedOn).not.toHaveBeenCalled();
  });

  it('checks the key before reading the body, so a bad body without a key is still 401', async () => {
    const app = fakes();

    expect((await send(app.handler, { authorization: null, body: '{not json' })).status).toBe(401);
  });

  it('answers 404 not_found for an unknown or inactive business (scenario "Key and business")', async () => {
    const app = fakes({ found: false });

    expect(await send(app.handler)).toEqual({ status: 404, body: '{"error":"not_found"}' });
  });

  it('answers 404 not_found for an id that is not a UUID, and writes nothing', async () => {
    const app = fakes();

    expect(await send(app.handler, { path: '/businesses/not-a-uuid/closed-today' })).toEqual({
      status: 404,
      body: '{"error":"not_found"}',
    });
    expect(app.updateClosedOn).not.toHaveBeenCalled();
  });

  it('answers 500 internal_error and logs the failure when the date cannot be stored', async () => {
    const failure = new Error('Data API unavailable');
    const app = fakes();
    app.updateClosedOn.mockRejectedValueOnce(failure);

    expect(await send(app.handler)).toEqual({ status: 500, body: '{"error":"internal_error"}' });
    expect(app.logError).toHaveBeenCalledWith(failure);
  });
});

// business-editing design D-12: one log line per editing request, never headers, keys, or the body.
describe('closed today request logs', () => {
  it('logs a save with its route template, outcome, and latency only', async () => {
    const app = fakes();

    await send(app.handler);

    expect(app.editing.logRequest).toHaveBeenCalledExactlyOnceWith({
      route: ROUTE,
      outcome: 'saved',
      latencyMs: expect.any(Number),
    });
  });

  it.each<[string, Parameters<typeof fakes>[0], CallOptions, string]>([
    ['unauthorized', {}, { authorization: 'Bearer wrong-key' }, 'unauthorized'],
    ['an invalid body', {}, { body: '{"closedToday":"yes"}' }, 'invalid'],
    ['a body that is not JSON', {}, { body: '{' }, 'invalid'],
    ['an unknown business', { found: false }, {}, 'not_found'],
  ])('logs one line with the outcome for %s', async (_case, options, call, outcome) => {
    const app = fakes(options);

    await send(app.handler, call);

    expect(app.editing.logRequest).toHaveBeenCalledOnce();
    expect(app.editing.logRequest.mock.calls[0]![0]).toMatchObject({ route: ROUTE, outcome });
  });

  it('never logs the header, the key, the path, or the body', async () => {
    const app = fakes();

    await send(app.handler);
    await send(app.handler, { authorization: 'Bearer wrong-key-texto-privado' });
    await send(app.handler, { body: '{"closedToday":"texto-privado"}' });

    const everything = inspect([app.editing.logRequest.mock.calls, app.logError.mock.calls], { depth: null });
    expect(everything).not.toContain(ADMIN_KEY);
    expect(everything).not.toContain('Bearer');
    expect(everything).not.toContain('texto-privado');
    expect(everything).not.toContain('closedToday');
    expect(everything).not.toContain(BUSINESS_ID);
    expect(everything).not.toContain('test-agent');
    expect(everything).not.toContain('203.0.113.7');
  });
});
