/**
 * `POST /photos`: stores one photo sent from the store page in admin mode, in the environment's R2 bucket, and
 * answers its name (infrastructure spec, "Photo upload route"; add-product-photos design D-21, D-22). The browser
 * then gives that name to the products with `PUT /businesses/{id}/catalog/photo` of the API.
 *
 * It is the only check of a photo's bytes, since photos come in only through it (design D-22). It logs nothing.
 */

interface PhotoBucket {
  put(key: string, value: ArrayBuffer, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
}

export interface PhotoUploadContext {
  request: Request;
  /** `ADMIN_KEY` is the encrypted secret of the `dev` Pages project only; `prod` has none (design D-24). */
  env: { PHOTOS: PhotoBucket; ADMIN_KEY?: string };
}

/** 150 KB (infrastructure spec, "Photo upload route"). */
const MAX_PHOTO_BYTES = 153_600;

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function sha256(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

/**
 * Compares the key sent with the secret in constant time (design D-22): both are hashed first, so the comparison
 * always runs over 32 bytes, whatever their lengths.
 */
async function isAdminKey(sent: string, secret: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([sha256(encoder.encode(sent)), sha256(encoder.encode(secret))]);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return difference === 0;
}

/** The format by the first bytes, never by a name or a declared type (design D-22). */
function photoFormat(bytes: Uint8Array): { extension: 'jpg' | 'webp'; contentType: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { extension: 'jpg', contentType: 'image/jpeg' };
  }
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    return { extension: 'webp', contentType: 'image/webp' };
  }
  return null;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function onRequestPost(context: PhotoUploadContext): Promise<Response> {
  const { request, env } = context;

  // Without the secret the route does not exist: that is how `prod` refuses (infrastructure spec, "The prod site").
  if (!env.ADMIN_KEY) {
    return new Response(null, { status: 404 });
  }

  // The key is checked before the body is read.
  const authorization = request.headers.get('Authorization') ?? '';
  const sentKey = authorization.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : '';
  if (!sentKey || !(await isAdminKey(sentKey, env.ADMIN_KEY))) {
    return jsonError(401, 'unauthorized');
  }

  // Refused by the declared length first, then again by the bytes actually read.
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_PHOTO_BYTES) {
    return jsonError(400, 'invalid_photo');
  }
  const body = await request.arrayBuffer();
  const bytes = new Uint8Array(body);
  const format = bytes.length > 0 && bytes.length <= MAX_PHOTO_BYTES ? photoFormat(bytes) : null;
  if (!format) {
    return jsonError(400, 'invalid_photo');
  }

  // The name of "Photo upload" in the business-catalog spec: the same bytes always give the same name.
  const name = `${toHex(await sha256(body))}.${format.extension}`;
  try {
    await env.PHOTOS.put(name, body, { httpMetadata: { contentType: format.contentType } });
  } catch {
    return jsonError(500, 'internal_error');
  }

  return new Response(JSON.stringify({ photo: name }), {
    status: 201,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
