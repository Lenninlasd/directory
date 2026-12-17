import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestPost } from '../../functions/photos/index.ts';

// Tests of `POST /photos` (infrastructure spec, "Photo upload route"; add-product-photos design D-21, D-22).
// They run in Node with a fake bucket: nothing calls Cloudflare.

const ADMIN_KEY = 'test-admin-key';
const MAX_BYTES = 153_600;

function jpeg(size = 10): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size).fill(7);
  bytes.set([0xff, 0xd8, 0xff]);
  return bytes;
}

function webp(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(16).fill(1);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  return bytes;
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function fakeBucket(failing = false) {
  const stored = new Map<string, { bytes: Uint8Array; contentType: string | undefined }>();
  return {
    stored,
    put: vi.fn(async (key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }) => {
      if (failing) {
        throw new Error('R2 unavailable');
      }
      stored.set(key, { bytes: new Uint8Array(value), contentType: options?.httpMetadata?.contentType });
    }),
  };
}

function upload(
  body: Uint8Array<ArrayBuffer> | null,
  { key = ADMIN_KEY as string | null, secret = ADMIN_KEY as string | null, bucket = fakeBucket() } = {},
) {
  const headers = new Headers();
  if (key !== null) {
    headers.set('Authorization', `Bearer ${key}`);
  }
  const request = new Request('https://alameda-dev.pages.dev/photos', { method: 'POST', headers, body });
  // `null` means a project with no secret, as `prod`; `undefined` would take the default above.
  const env = secret === null ? { PHOTOS: bucket } : { PHOTOS: bucket, ADMIN_KEY: secret };
  return { request, bucket, response: onRequestPost({ request, env }) };
}

async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

const logs = ['log', 'info', 'warn', 'error', 'debug'] as const;

beforeEach(() => {
  for (const level of logs) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});

afterEach(() => {
  for (const level of logs) {
    expect(console[level]).not.toHaveBeenCalled();
  }
  vi.restoreAllMocks();
});

describe('POST /photos', () => {
  it.each([
    ['JPEG', jpeg(), 'jpg', 'image/jpeg'],
    ['WebP', webp(), 'webp', 'image/webp'],
  ])('stores a %s under its SHA-256 name with its type and answers 201', async (_format, bytes, extension, type) => {
    const { response, bucket } = upload(bytes);

    const answered = await response;

    const name = `${sha256(bytes)}.${extension}`;
    expect(answered.status).toBe(201);
    expect(await answered.json()).toEqual({ photo: name });
    expect(bucket.stored.get(name)).toEqual({ bytes, contentType: type });
  });

  it('gives the same name to the same bytes sent twice, and keeps one stored photo', async () => {
    const bucket = fakeBucket();

    const first = await (await upload(jpeg(), { bucket }).response).json();
    const second = await (await upload(jpeg(), { bucket }).response).json();

    expect(first).toEqual(second);
    expect(bucket.stored.size).toBe(1);
  });

  it.each([
    ['no key', null],
    ['a wrong key', 'wrong-key'],
    ['a key of another length', `${ADMIN_KEY}x`],
  ])('answers 401 for %s without reading the body or storing anything', async (_case, key) => {
    const { response, request, bucket } = upload(jpeg(), { key });

    await expectError(await response, 401, 'unauthorized');
    expect(request.bodyUsed).toBe(false);
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it('answers 401 for an Authorization header that is not a bearer key', async () => {
    const bucket = fakeBucket();
    const request = new Request('https://alameda-dev.pages.dev/photos', {
      method: 'POST',
      headers: { Authorization: ADMIN_KEY },
      body: jpeg(),
    });

    await expectError(await onRequestPost({ request, env: { PHOTOS: bucket, ADMIN_KEY } }), 401, 'unauthorized');
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty body', new Uint8Array(0)],
    ['no body', null],
    ['153,601 bytes', jpeg(MAX_BYTES + 1)],
    ['a PNG', PNG],
    ['two bytes of a JPEG', new Uint8Array([0xff, 0xd8])],
  ])('answers 400 for %s and stores nothing', async (_case, body) => {
    const { response, bucket } = upload(body);

    await expectError(await response, 400, 'invalid_photo');
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it('refuses a declared length over the limit without reading the body', async () => {
    const bucket = fakeBucket();
    const request = new Request('https://alameda-dev.pages.dev/photos', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ADMIN_KEY}`, 'Content-Length': String(MAX_BYTES + 1) },
      body: jpeg(),
    });

    await expectError(await onRequestPost({ request, env: { PHOTOS: bucket, ADMIN_KEY } }), 400, 'invalid_photo');
    expect(request.bodyUsed).toBe(false);
  });

  it('stores a photo of exactly 153,600 bytes', async () => {
    const { response, bucket } = upload(jpeg(MAX_BYTES));

    expect((await response).status).toBe(201);
    expect(bucket.stored.size).toBe(1);
  });

  it('answers 500 when the photo cannot be stored', async () => {
    const { response } = upload(jpeg(), { bucket: fakeBucket(true) });

    await expectError(await response, 500, 'internal_error');
  });

  it('answers 404 with no body when the project has no admin key, as in prod', async () => {
    const { response, request, bucket } = upload(jpeg(), { secret: null });

    const answered = await response;
    expect(answered.status).toBe(404);
    expect(await answered.text()).toBe('');
    expect(request.bodyUsed).toBe(false);
    expect(bucket.put).not.toHaveBeenCalled();
  });
});
