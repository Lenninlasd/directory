import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from '../../src/search/searchSettings.ts';
import { createVoyageClient, EmbeddingFailed } from '../../src/search/voyageClient.ts';

// add-directory-assistant design D-6: Voyage AI over fetch, no SDK. No test reaches the network.
const API_KEY = 'test-voyage-key';

function vector(seed: number): number[] {
  return Array.from({ length: EMBEDDING_DIMENSIONS }, (_, position) => seed + position / 10_000);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** A fake `fetch` that records each call and answers with `answer`. */
function fakeFetch(answer: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFunction = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return answer();
  });
  return { fetchFunction: fetchFunction as unknown as typeof fetch, calls };
}

function sentBody(init: RequestInit): unknown {
  return JSON.parse(String(init.body));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createVoyageClient', () => {
  it('posts the texts to the embeddings endpoint with the key, model, dimensions, and input type', async () => {
    const { fetchFunction, calls } = fakeFetch(() =>
      jsonResponse({ object: 'list', data: [{ object: 'embedding', embedding: vector(1), index: 0 }] }),
    );
    const embed = createVoyageClient(API_KEY, fetchFunction);

    await embed(['pizza hawaiana'], 'query');

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://api.voyageai.com/v1/embeddings');
    expect(calls[0]?.init.method).toBe('POST');
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get('Authorization')).toBe(`Bearer ${API_KEY}`);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(sentBody(calls[0]!.init)).toEqual({
      input: ['pizza hawaiana'],
      model: 'voyage-4',
      input_type: 'query',
      output_dimension: 1024,
    });
    expect(EMBEDDING_MODEL).toBe('voyage-4');
  });

  it('sends input_type document for stored text', async () => {
    const { fetchFunction, calls } = fakeFetch(() =>
      jsonResponse({ data: [{ embedding: vector(1), index: 0 }] }),
    );

    await createVoyageClient(API_KEY, fetchFunction)(['Pizzas\nPizza hawaiana'], 'document');

    expect(sentBody(calls[0]!.init)).toMatchObject({ input_type: 'document' });
  });

  it('returns the embeddings in the order of the texts, by index', async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse({
        data: [
          { embedding: vector(3), index: 2 },
          { embedding: vector(1), index: 0 },
          { embedding: vector(2), index: 1 },
        ],
      }),
    );

    const embeddings = await createVoyageClient(API_KEY, fetchFunction)(['a', 'b', 'c'], 'document');

    expect(embeddings.map((embedding) => embedding[0])).toEqual([1, 2, 3]);
  });

  it('makes no request for no texts', async () => {
    const { fetchFunction, calls } = fakeFetch(() => jsonResponse({ data: [] }));

    expect(await createVoyageClient(API_KEY, fetchFunction)([], 'document')).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('throws an error that names the status and holds neither the response body nor the key', async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse({ detail: `Invalid key ${API_KEY} for input "pizza hawaiana"` }, 401),
    );

    const error = await createVoyageClient(API_KEY, fetchFunction)(['pizza hawaiana'], 'query').catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(EmbeddingFailed);
    expect((error as EmbeddingFailed).status).toBe(401);
    expect((error as Error).message).toContain('401');
    const everything = JSON.stringify({ ...(error as object), message: (error as Error).message, cause: String((error as Error).cause) });
    expect(everything).not.toContain(API_KEY);
    expect(everything).not.toContain('pizza hawaiana');
    expect(everything).not.toContain('Invalid key');
  });

  it.each([
    ['fewer embeddings than texts', { data: [{ embedding: vector(1), index: 0 }] }],
    ['an embedding of another size', { data: [{ embedding: [0.1, 0.2], index: 0 }, { embedding: vector(2), index: 1 }] }],
    ['a repeated index', { data: [{ embedding: vector(1), index: 0 }, { embedding: vector(2), index: 0 }] }],
    ['no data', { detail: 'nothing' }],
  ])('throws on a malformed answer: %s', async (_case, body) => {
    const { fetchFunction } = fakeFetch(() => jsonResponse(body));

    await expect(createVoyageClient(API_KEY, fetchFunction)(['a', 'b'], 'document')).rejects.toBeInstanceOf(
      EmbeddingFailed,
    );
  });

  it('aborts a request after 3 seconds', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const { fetchFunction, calls } = fakeFetch(() => jsonResponse({ data: [{ embedding: vector(1), index: 0 }] }));

    await createVoyageClient(API_KEY, fetchFunction)(['a'], 'query');

    expect(timeout).toHaveBeenCalledWith(3000);
    expect(calls[0]?.init.signal).toBe(timeout.mock.results[0]?.value);
  });

  it('throws EmbeddingFailed, without a status, when the request times out or the network fails', async () => {
    const timedOut = fakeFetch(() => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError')));
    const offline = fakeFetch(() => Promise.reject(new TypeError('fetch failed')));

    for (const { fetchFunction } of [timedOut, offline]) {
      const error = await createVoyageClient(API_KEY, fetchFunction)(['a'], 'query').catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(EmbeddingFailed);
      expect((error as EmbeddingFailed).status).toBeNull();
    }
  });
});
