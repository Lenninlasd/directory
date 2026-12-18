import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createPhotoStorage, PHOTO_BUCKETS, WRANGLER_VERSION, type RunProcess } from '../../scripts/photoStorage.ts';

// business-catalog spec, "Catalog promotion"; add-product-photos design D-8 and D-13. The process runner is a fake,
// so no test calls Wrangler. The photo names are invented.

const JPG = 'c0535e4be2b79ffd93291305436bf889314e4a3faec05ecffcbb7df31ad9e51a.jpg';
const WEBP = '0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0.webp';
const FILE = '/tmp/alameda-photos-abc/photo';

function storage(runProcess: RunProcess = vi.fn(async () => {})) {
  return { runProcess, photoStorage: createPhotoStorage(runProcess) };
}

describe('photoStorage', () => {
  it('names the bucket of each environment (infra/README.md, "Photo storage per environment")', () => {
    expect(PHOTO_BUCKETS).toEqual({ dev: 'alameda-dev-photos', prod: 'alameda-prod-photos' });
  });

  it('pins the Wrangler version of infra/deploy.sh', () => {
    const deployScript = readFileSync(new URL('../../../infra/deploy.sh', import.meta.url), 'utf8');

    expect(deployScript).toContain(`readonly WRANGLER_VERSION=${WRANGLER_VERSION}\n`);
  });

  it('downloads a photo with `r2 object get` from the remote bucket to the file', async () => {
    const { runProcess, photoStorage } = storage();

    await photoStorage.downloadPhoto(PHOTO_BUCKETS.dev, JPG, FILE);

    expect(runProcess).toHaveBeenCalledExactlyOnceWith('pnpm', [
      'dlx',
      `wrangler@${WRANGLER_VERSION}`,
      'r2',
      'object',
      'get',
      `alameda-dev-photos/${JPG}`,
      '--file',
      FILE,
      '--remote',
    ]);
  });

  it.each([
    [JPG, 'image/jpeg'],
    [WEBP, 'image/webp'],
  ])('uploads %s with `r2 object put` to the remote bucket, with the content type %s', async (name, contentType) => {
    const { runProcess, photoStorage } = storage();

    await photoStorage.uploadPhoto(PHOTO_BUCKETS.prod, name, FILE);

    expect(runProcess).toHaveBeenCalledExactlyOnceWith('pnpm', [
      'dlx',
      `wrangler@${WRANGLER_VERSION}`,
      'r2',
      'object',
      'put',
      `alameda-prod-photos/${name}`,
      '--file',
      FILE,
      '--content-type',
      contentType,
      '--remote',
    ]);
  });

  it.each([
    ['download', (photoStorage: ReturnType<typeof createPhotoStorage>) => photoStorage.downloadPhoto(PHOTO_BUCKETS.dev, JPG, FILE)],
    ['upload', (photoStorage: ReturnType<typeof createPhotoStorage>) => photoStorage.uploadPhoto(PHOTO_BUCKETS.prod, JPG, FILE)],
  ])('turns a failed %s into an error that names no path, bucket, or photo', async (_case, copy) => {
    const { photoStorage } = storage(
      vi.fn(async () => {
        throw new Error(`Command failed: pnpm dlx wrangler r2 object get alameda-dev-photos/${JPG} --file ${FILE}`);
      }),
    );

    const error = await copy(photoStorage).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    const { message } = error as Error;
    expect(message).toMatch(/^Wrangler could not (download|upload) a photo/);
    for (const value of [FILE, '/tmp', 'alameda-', JPG.slice(0, 16)]) {
      expect(message).not.toContain(value);
    }
  });
});
