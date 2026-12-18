/**
 * `GET /photos/{name}`: serves one product photo from the environment's R2 bucket, on the site's own address
 * (infrastructure spec, "Photo storage"; add-product-photos design D-4 to D-6). It runs on Cloudflare Pages
 * Functions, not in the browser bundle.
 *
 * The few Cloudflare types it needs are declared here, so no package is added only for types (design D-5).
 */

interface PhotoObject {
  body: ReadableStream;
}

interface PhotoBucket {
  get(key: string): Promise<PhotoObject | null>;
}

interface PhotoCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

export interface PhotoRequestContext {
  request: Request;
  env: { PHOTOS: PhotoBucket };
  /**
   * The catch-all `[[path]].ts` gives the segments after `/photos/` as a list, and none for `/photos` and
   * `/photos/`, so every photo address reaches this function and none gets the app's page (design D-5).
   */
  params: { path?: string | string[] };
  waitUntil(promise: Promise<unknown>): void;
}

/** The stored name of a photo: its SHA-256 and its format (business-catalog spec, "Photo upload"; design D-2). */
const PHOTO_NAME = /^[0-9a-f]{64}\.(jpg|webp)$/;

const CONTENT_TYPES = { jpg: 'image/jpeg', webp: 'image/webp' } as const;

/**
 * Seven days, not a year as `/assets/*`: a business can ask to withdraw a photo, and this bounds how long a copy
 * survives its deletion (design D-6). The name changes with the content, so a copy is never stale.
 */
const PHOTO_CACHE_CONTROL = 'public, max-age=604800, immutable';

function notFound(): Response {
  return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
}

export async function onRequestGet(context: PhotoRequestContext): Promise<Response> {
  const path = context.params.path;
  const segment = Array.isArray(path) && path.length === 1 ? path[0] : undefined;
  const match = segment === undefined ? null : PHOTO_NAME.exec(segment);
  if (!match) {
    return notFound();
  }
  const photoName = match[0];

  // `caches.default` exists only on Cloudflare; the DOM types know `caches` without it.
  const cache = (caches as unknown as { default: PhotoCache }).default;
  const cached = await cache.match(context.request);
  if (cached) {
    return cached;
  }

  const photo = await context.env.PHOTOS.get(photoName);
  if (!photo) {
    return notFound();
  }

  // `_headers` does not apply to functions, so the function sets every header itself (design D-5).
  const response = new Response(photo.body, {
    headers: {
      'Content-Type': CONTENT_TYPES[match[1] as keyof typeof CONTENT_TYPES],
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': PHOTO_CACHE_CONTROL,
    },
  });
  context.waitUntil(cache.put(context.request, response.clone()));
  return response;
}
