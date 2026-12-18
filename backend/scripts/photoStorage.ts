import { execFile } from 'node:child_process';

/**
 * Copies photo files between the photo storage of `dev` and of `prod` with Wrangler, which uses the Cloudflare
 * login the deploy already needs (business-catalog spec, "Catalog promotion"; add-product-photos design D-8). Each
 * call is one child process with no shell. Wrangler's own output names the file, so it is never printed, and an
 * error says only which step failed.
 */

/** The version `infra/deploy.sh` and `docs/dependencies.md` pin. A test keeps it equal to the script's. */
export const WRANGLER_VERSION = '4.151.1';

/** The photo bucket of each environment ("Photo storage per environment" in `infra/README.md`). */
export const PHOTO_BUCKETS = { dev: 'alameda-dev-photos', prod: 'alameda-prod-photos' } as const;

/** Runs a command with its arguments and no shell. Resolves when it exits with 0, and rejects otherwise. */
export type RunProcess = (command: string, args: string[]) => Promise<void>;

export interface PhotoStorage {
  /** Writes the stored photo `name` of `bucket` to `file`. */
  downloadPhoto(bucket: string, name: string, file: string): Promise<void>;
  /** Stores `file` as the photo `name` of `bucket`, with the content type of its format. */
  uploadPhoto(bucket: string, name: string, file: string): Promise<void>;
}

/** A stored name ends with its format (business-catalog spec, "Photo upload"). */
function contentTypeOf(name: string): string {
  return name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
}

export function createPhotoStorage(runProcess: RunProcess): PhotoStorage {
  const wrangler = (args: string[]) => runProcess('pnpm', ['dlx', `wrangler@${WRANGLER_VERSION}`, ...args]);
  return {
    async downloadPhoto(bucket, name, file) {
      try {
        await wrangler(['r2', 'object', 'get', `${bucket}/${name}`, '--file', file, '--remote']);
      } catch (error) {
        throw new Error('Wrangler could not download a photo', { cause: error });
      }
    },
    async uploadPhoto(bucket, name, file) {
      try {
        await wrangler(['r2', 'object', 'put', `${bucket}/${name}`, '--file', file, '--content-type', contentTypeOf(name), '--remote']);
      } catch (error) {
        throw new Error('Wrangler could not upload a photo', { cause: error });
      }
    },
  };
}

/**
 * The real runner. Its output is kept in memory and dropped, and its standard input is closed, so a question from
 * Wrangler fails instead of waiting. The error names the exit code only, never the command line.
 */
export const runProcess: RunProcess = (command, args) =>
  new Promise((resolve, reject) => {
    const child = execFile(command, args, { maxBuffer: 16 * 1024 * 1024 }, (error) => {
      if (error === null) {
        resolve();
        return;
      }
      reject(new Error(`The process exited with code ${String(error.code ?? 'unknown')}`));
    });
    child.stdin?.end();
  });
