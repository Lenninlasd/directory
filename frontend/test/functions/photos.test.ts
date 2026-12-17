import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet } from '../../functions/photos/[name].ts';

// Tests of `GET /photos/{name}` (infrastructure spec, "Photo storage"; add-product-photos design D-5, D-6).
// They run in Node, with a fake bucket and a fake Cloudflare cache: nothing calls Cloudflare.

const JPEG_NAME = `${'a'.repeat(64)}.jpg`;
const WEBP_NAME = `${'b'.repeat(64)}.webp`;
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 4, 5, 6]);

function fakeBucket(objects: Record<string, Uint8Array<ArrayBuffer>>) {
  return {
    get: vi.fn(async (key: string) => {
      const bytes = objects[key];
      return bytes ? { body: new Response(bytes).body as ReadableStream } : null;
    }),
  };
}

function fakeCache(entries: Record<string, Response> = {}) {
  return {
    match: vi.fn(async (request: Request) => entries[request.url]?.clone()),
    put: vi.fn(async (request: Request, response: Response) => {
      entries[request.url] = response;
    }),
  };
}

function call(name: string | string[], bucket: ReturnType<typeof fakeBucket>, cache = fakeCache()) {
  vi.stubGlobal('caches', { default: cache });
  const pending: Promise<unknown>[] = [];
  const response = onRequestGet({
    request: new Request(`https://alameda-dev.pages.dev/photos/${Array.isArray(name) ? name.join('/') : name}`),
    env: { PHOTOS: bucket },
    params: { name },
    waitUntil: (promise: Promise<unknown>) => {
      pending.push(promise);
    },
  });
  return { response, cache, settled: async () => Promise.all(pending) };
}

async function expectNotFound(response: Response) {
  expect(response.status).toBe(404);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.text()).toBe('');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GET /photos/{name}', () => {
  it.each([
    [JPEG_NAME, JPEG_BYTES, 'image/jpeg'],
    [WEBP_NAME, WEBP_BYTES, 'image/webp'],
  ])('answers 200 with the stored photo %s, its type, and the exact headers', async (name, bytes, type) => {
    const bucket = fakeBucket({ [name]: bytes });

    const response = await call(name, bucket).response;

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe(type);
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=604800, immutable');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    expect(bucket.get).toHaveBeenCalledWith(name);
  });

  it('answers 404 with no-store for a name with the right form that is not stored', async () => {
    const bucket = fakeBucket({});
    const { response, cache, settled } = call(JPEG_NAME, bucket);

    await expectNotFound(await response);
    await settled();
    expect(bucket.get).toHaveBeenCalledWith(JPEG_NAME);
    expect(cache.put).not.toHaveBeenCalled();
  });

  it.each([
    ['uppercase', `${'A'.repeat(64)}.jpg`],
    ['63 characters', `${'a'.repeat(63)}.jpg`],
    ['another extension', `${'a'.repeat(64)}.png`],
    ['an uppercase extension', `${'a'.repeat(64)}.JPG`],
    ['a path', `x/${'a'.repeat(64)}.jpg`],
    ['a parent folder', `..%2F${'a'.repeat(64)}.jpg`],
    ['no name', ''],
  ])('answers 404 with no-store and never reads the bucket or the cache for %s', async (_case, name) => {
    const bucket = fakeBucket({ [name]: JPEG_BYTES });
    const { response, cache } = call(name, bucket);

    await expectNotFound(await response);
    expect(bucket.get).not.toHaveBeenCalled();
    expect(cache.match).not.toHaveBeenCalled();
  });

  it('answers 404 for several path segments, which the router gives as a list', async () => {
    const bucket = fakeBucket({});
    const { response } = call(['x', JPEG_NAME], bucket);

    await expectNotFound(await response);
    expect(bucket.get).not.toHaveBeenCalled();
  });

  it('answers a cached photo from the cache without reading the bucket', async () => {
    const bucket = fakeBucket({ [JPEG_NAME]: JPEG_BYTES });
    const cached = new Response(JPEG_BYTES, { headers: { 'Content-Type': 'image/jpeg' } });
    const cache = fakeCache({ [`https://alameda-dev.pages.dev/photos/${JPEG_NAME}`]: cached });

    const response = await call(JPEG_NAME, bucket, cache).response;

    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG_BYTES);
    expect(bucket.get).not.toHaveBeenCalled();
  });

  it('puts a photo read from the bucket in the cache, with the same headers and bytes', async () => {
    const bucket = fakeBucket({ [JPEG_NAME]: JPEG_BYTES });
    const { response, cache, settled } = call(JPEG_NAME, bucket);

    const answered = await response;
    await settled();

    expect(cache.put).toHaveBeenCalledTimes(1);
    const [request, stored] = cache.put.mock.calls[0] as [Request, Response];
    expect(request.url).toBe(`https://alameda-dev.pages.dev/photos/${JPEG_NAME}`);
    expect(stored.headers.get('Cache-Control')).toBe('public, max-age=604800, immutable');
    expect(new Uint8Array(await stored.arrayBuffer())).toEqual(JPEG_BYTES);
    expect(new Uint8Array(await answered.arrayBuffer())).toEqual(JPEG_BYTES);
  });
});
