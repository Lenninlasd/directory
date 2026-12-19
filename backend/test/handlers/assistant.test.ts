import type Anthropic from '@anthropic-ai/sdk';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { PassThrough, type Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssistantDependencies } from '../../src/assistant/assistantService.ts';

// directory-assistant spec, "Assistant route", "Assistant stream", and "Assistant privacy"; infrastructure spec,
// "Cross-origin access"; add-directory-assistant design D-9 and D-21. No test calls a model or reads a key.

const metadata = vi.fn();

// The Lambda runtime provides it, and the module uses it as soon as it is imported. As in the runtime, the metadata is
// sent on the first `write`, and `end(chunk)` does not send it: API Gateway then answers `502` (task 6.3, in `dev`).
vi.stubGlobal('awslambda', {
  streamifyResponse: (handler: unknown) => handler,
  HttpResponseStream: {
    from: (stream: Writable, value: unknown) => {
      const write = stream.write.bind(stream) as (chunk: unknown) => boolean;
      let isFirst = true;
      stream.write = ((chunk: unknown) => {
        if (isFirst) {
          isFirst = false;
          metadata(value);
        }
        return write(chunk);
      }) as Writable['write'];
      return stream;
    },
  },
});
vi.stubEnv('FRONTEND_ORIGIN', 'https://frontend.test');
const { createAssistantHandler, handler: exportedHandler } = await import('../../src/handlers/assistant.ts');

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const BODY = JSON.stringify({ messages: [{ role: 'user', content: 'pizza secreta' }], trigger: 'enter' });

/** The dependencies of a run that finds nothing, whose model writes one sentence. */
function fakeDependencies(signal: AbortSignal) {
  return {
    embed: vi.fn<AssistantDependencies['embed']>(async () => [[0.1]]),
    searchBusinesses: vi.fn<AssistantDependencies['searchBusinesses']>(async () => []),
    searchProducts: vi.fn<AssistantDependencies['searchProducts']>(async () => []),
    listBusinesses: vi.fn<AssistantDependencies['listBusinesses']>(async () => []),
    findBusiness: vi.fn<AssistantDependencies['findBusiness']>(async () => null),
    findCardRows: vi.fn<AssistantDependencies['findCardRows']>(async () => []),
    streamModel: vi.fn<AssistantDependencies['streamModel']>(async (_request, { onText }) => {
      onText('No encontré ');
      onText('nada.');
      return { stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } } as Anthropic.Message;
    }),
    now: () => new Date('2026-12-07T17:30:00Z'),
    isClosed: () => signal.aborted,
    log: vi.fn<AssistantDependencies['log']>((line) => console.log(JSON.stringify(line))),
  };
}

function setUp() {
  const createDependencies = vi.fn(async (signal: AbortSignal) => fakeDependencies(signal));
  const stream = new PassThrough();
  const handler = createAssistantHandler(createDependencies);
  return {
    createDependencies,
    stream,
    invoke: (body: string | null, isBase64Encoded = false) => handler({ body, isBase64Encoded }, stream),
    /** What was written, once the handler has ended the stream. */
    written: async () => Buffer.concat(await stream.toArray()).toString('utf8'),
  };
}

describe('the assistant handler', () => {
  it.each([
    ['not JSON', 'pizza', false],
    ['no body', null, false],
    ['a question too short', BODY.replace('pizza secreta', 'pi'), false],
    ['a base64 body that is not valid', Buffer.from('{"messages":[]}').toString('base64'), true],
    ['a body in base64 that does not say so', Buffer.from(BODY).toString('base64'), false],
  ])('refuses %s with a 400, and calls nothing (scenario "An invalid body")', async (_name, body, isBase64Encoded) => {
    const { createDependencies, invoke, written } = setUp();

    await invoke(body, isBase64Encoded);

    expect(metadata).toHaveBeenCalledExactlyOnceWith({
      statusCode: 400,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': 'https://frontend.test',
      },
    });
    expect(await written()).toBe('{"error":"invalid_request"}');
    expect(createDependencies).not.toHaveBeenCalled();
  });

  it.each([
    ['a question', BODY, false],
    ['a question in base64', Buffer.from(BODY).toString('base64'), true],
  ])('answers %s with one event per line', async (_name, body, isBase64Encoded) => {
    const { invoke, written } = setUp();
    vi.spyOn(console, 'log').mockReturnValue();

    await invoke(body, isBase64Encoded);

    expect(metadata).toHaveBeenCalledExactlyOnceWith({
      statusCode: 200,
      headers: {
        'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': 'https://frontend.test',
      },
    });
    expect(await written()).toBe(
      '{"type":"text","text":"No encontré"}\n{"type":"text","text":" nada."}\n{"type":"answer","cards":[]}\n',
    );
  });

  it('stops the run when the visitor leaves', async () => {
    const { createDependencies, invoke, stream } = setUp();
    let runDependencies: ReturnType<typeof fakeDependencies> | undefined;
    createDependencies.mockImplementation(async (signal) => {
      runDependencies = fakeDependencies(signal);
      runDependencies.log.mockReturnValue();
      // A call that only ends when it is aborted.
      runDependencies.streamModel.mockImplementation(
        () => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
      );
      return runDependencies;
    });

    const run = invoke(BODY);
    await vi.waitFor(() => expect(runDependencies?.streamModel).toHaveBeenCalledOnce());
    stream.destroy();
    await run;

    expect(runDependencies?.isClosed()).toBe(true);
    expect(runDependencies?.log).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ reason: 'visitor_left' }));
  });

  it('logs nothing of the body', async () => {
    const logs = (['log', 'info', 'warn', 'error'] as const).map((name) => vi.spyOn(console, name).mockReturnValue());

    await setUp().invoke(BODY);
    await setUp().invoke('{"pizza": "secreta"');

    const logged = logs.flatMap((spy) => spy.mock.calls);
    expect(logged).toHaveLength(1);
    expect(JSON.stringify(logged)).not.toContain('secreta');
  });
});

// move-database-to-neon design D-4: the handler that the Lambda runs, with its real dependencies.
describe('the connections of the exported handler', () => {
  const VOYAGE_PARAMETER = '/alameda/dev/voyage-api-key';
  const ANTHROPIC_PARAMETER = '/alameda/dev/anthropic-api-key';
  const DATABASE_PARAMETER = '/alameda/dev/database-url';

  // `streamifyResponse` is stubbed above, so the exported handler is the plain function.
  const invokeExported = (stream: Writable) =>
    (exportedHandler as unknown as ReturnType<typeof createAssistantHandler>)({ body: BODY, isBase64Encoded: false }, stream);

  function stubParameters(databaseParameter: string) {
    vi.stubEnv('VOYAGE_API_KEY_PARAMETER', VOYAGE_PARAMETER);
    vi.stubEnv('ANTHROPIC_API_KEY_PARAMETER', ANTHROPIC_PARAMETER);
    vi.stubEnv('DATABASE_URL_PARAMETER', databaseParameter);
    // A string that database.ts refuses, so no test opens a connection.
    return vi.spyOn(SSMClient.prototype, 'send').mockImplementation(async () => ({
      Parameter: { Value: 'postgresql://example-role:example-password@db.example.com/alameda?sslmode=require' },
    }));
  }

  it('reads the connection string with the keys on each request', async () => {
    const send = stubParameters(DATABASE_PARAMETER);

    for (let request = 0; request < 2; request += 1) {
      await expect(invokeExported(new PassThrough())).rejects.toThrow(
        'The database connection string must be a URL with sslmode=verify-full',
      );
    }

    const names = send.mock.calls.map(([command]) => (command as GetParameterCommand).input.Name);
    expect(names.toSorted()).toEqual(
      [ANTHROPIC_PARAMETER, ANTHROPIC_PARAMETER, DATABASE_PARAMETER, DATABASE_PARAMETER, VOYAGE_PARAMETER, VOYAGE_PARAMETER],
    );
  });

  it('fails before it starts the answer when the database parameter is missing, and says which one', async () => {
    stubParameters('');

    await expect(invokeExported(new PassThrough())).rejects.toThrow('Missing environment variable DATABASE_URL_PARAMETER');

    expect(metadata).not.toHaveBeenCalled();
  });
});
