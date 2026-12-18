import { RDSDataClient } from '@aws-sdk/client-rds-data';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { createDataApi, type DataApi } from '../src/db/dataApi.ts';
import { contentFingerprint, type FingerprintProduct } from '../src/domain/catalogFingerprint.ts';
import { photoNameFor } from '../src/domain/photoName.ts';
import {
  findImportProducts,
  findPlaceCatalog,
  insertPromotedImport,
  replaceProducts,
  type PlaceCatalog,
  type PublishedImport,
} from '../src/repositories/catalogPromotionRepository.ts';
import { describeError, readStackSettingsWithAwsCli, REGION, type StackSettings } from './migrate.ts';
import { createPhotoStorage, PHOTO_BUCKETS, runProcess, type PhotoStorage } from './photoStorage.ts';

/**
 * Copies the catalog published in `dev` for one business to `prod`, exactly as it was reviewed (business-catalog
 * spec, "Catalog promotion"; add-catalog-api design D-9 and D-10). The business is named by its Google place id,
 * the only id it has in both environments. It writes in one `prod` transaction, reads the products back, and
 * rolls back unless their fingerprint is the `dev` one. Before that transaction, the photos `prod` does not use yet
 * are copied from the photo storage of `dev` to the one of `prod`, each checked against its name (add-product-photos
 * design D-8, D-13). Without `--apply` it is a dry run. It never prints a value of the menu or a photo name, only
 * the business's name, counts, and fingerprints.
 *
 * Usage: node backend/scripts/promote-catalog.ts <google-place-id> [--apply]
 */

const USAGE = 'Usage: node backend/scripts/promote-catalog.ts <google-place-id> [--apply]';

export interface PromotionDependencies {
  readStackSettings(stackName: string): Promise<StackSettings>;
  createDatabase(settings: StackSettings): DataApi;
  /** Asks a question in the terminal and returns the answer. */
  askConfirmation(question: string): Promise<string>;
  photoStorage: PhotoStorage;
  /** A new empty folder for the photos on their way to `prod`. */
  createTemporaryFolder(): Promise<string>;
  /** Deletes the folder and everything in it. */
  removeFolder(path: string): Promise<void>;
  readFile(path: string): Promise<Uint8Array>;
  log(line: string): void;
  logError(line: string): void;
}

/** A reason to roll back that names no value of the menu, so it can be printed. */
class RollbackReason extends Error {}

/** A reason a photo was not copied. It names no photo and no path, so it can be printed. */
class PhotoCopyFailure extends Error {}

interface Plan {
  prod: DataApi;
  devCatalog: PlaceCatalog;
  devImport: PublishedImport;
  devProducts: FingerprintProduct[];
  prodCatalog: PlaceCatalog;
  /** The photo names of the dev products that prod's current catalog does not use, once each. */
  photosToCopy: string[];
}

/** Reads both environments. Returns the plan, or the line that explains why nothing can be promoted. */
async function readPlan(placeId: string, dependencies: PromotionDependencies): Promise<Plan | string> {
  const dev = dependencies.createDatabase(await dependencies.readStackSettings('alameda-dev'));
  const prod = dependencies.createDatabase(await dependencies.readStackSettings('alameda-prod'));
  const devCatalog = await findPlaceCatalog(dev.execute, placeId);
  if (devCatalog === null) {
    return `Refused: no active business of dev has the place id ${placeId}. Nothing was written.`;
  }
  const prodCatalog = await findPlaceCatalog(prod.execute, placeId);
  if (prodCatalog === null) {
    return `Refused: no active business of prod has the place id ${placeId}. Nothing was written.`;
  }
  const devImport = devCatalog.latestImport;
  if (devImport === null) {
    return `Refused: ${devCatalog.name} has no published catalog in dev. Nothing was written.`;
  }
  const devProducts = await findImportProducts(dev.execute, devImport.importId);
  // A photo prod's catalog already uses is in prod's storage, since it was copied when that catalog was promoted.
  const prodImport = prodCatalog.latestImport;
  const prodProducts = prodImport === null ? [] : await findImportProducts(prod.execute, prodImport.importId);
  const prodPhotos = new Set(prodProducts.map((product) => product.photo));
  const devPhotos = new Set(devProducts.flatMap((product) => (product.photo == null ? [] : [product.photo])));
  const photosToCopy = [...devPhotos].filter((photo) => !prodPhotos.has(photo));
  return { prod, devCatalog, devImport, devProducts, prodCatalog, photosToCopy };
}

/** The bytes a stored name was computed from: its name is their SHA-256 and their format. */
function matchesName(bytes: Uint8Array, name: string): boolean {
  return photoNameFor(bytes, name.endsWith('.webp') ? 'webp' : 'jpg') === name;
}

/**
 * Copies each photo from dev's storage to prod's, one after another, through a temporary folder that is always
 * deleted (design D-8, D-13). A photo that cannot be read, does not match its name, or cannot be stored stops the
 * copy with a `PhotoCopyFailure`. A photo copied before a failure stays in prod's storage, unused, as a photo
 * stored before its product does (design D-9).
 */
async function copyPhotos(names: string[], dependencies: PromotionDependencies): Promise<void> {
  if (names.length === 0) {
    return;
  }
  const folder = await dependencies.createTemporaryFolder();
  try {
    for (const [index, name] of names.entries()) {
      dependencies.log(`Photo ${index + 1} of ${names.length}`);
      const file = join(folder, name);
      let bytes: Uint8Array;
      try {
        await dependencies.photoStorage.downloadPhoto(PHOTO_BUCKETS.dev, name, file);
        bytes = await dependencies.readFile(file);
      } catch {
        throw new PhotoCopyFailure('a photo could not be read from dev');
      }
      if (!matchesName(bytes, name)) {
        throw new PhotoCopyFailure('a photo of dev does not match its name');
      }
      try {
        await dependencies.photoStorage.uploadPhoto(PHOTO_BUCKETS.prod, name, file);
      } catch {
        throw new PhotoCopyFailure('a photo could not be stored in prod');
      }
    }
  } finally {
    await dependencies.removeFolder(folder);
  }
}

/** Runs the command and returns the process exit code. */
export async function promoteCatalog(args: string[], dependencies: PromotionDependencies): Promise<number> {
  const values = args.filter((arg) => !arg.startsWith('--'));
  const options = args.filter((arg) => arg.startsWith('--'));
  const [placeId] = values;

  // Wrong arguments read nothing, in any environment.
  if (placeId === undefined || placeId.trim() === '' || values.length > 1) {
    dependencies.logError(USAGE);
    return 1;
  }
  const unknownOption = options.find((option) => option !== '--apply');
  if (unknownOption !== undefined) {
    dependencies.logError(`Unknown option "${unknownOption}". ${USAGE}`);
    return 1;
  }
  const apply = options.includes('--apply');

  let plan: Plan | string;
  try {
    plan = await readPlan(placeId, dependencies);
  } catch (error) {
    // Reading never quotes a stored value: the repository's errors name the column only.
    dependencies.logError(describeError(error));
    return 1;
  }
  if (typeof plan === 'string') {
    dependencies.logError(plan);
    return 1;
  }

  const { prod, devCatalog, devImport, devProducts, prodCatalog, photosToCopy } = plan;
  const prodFingerprint = prodCatalog.latestImport?.contentSha256 ?? null;
  dependencies.log(`Business: ${devCatalog.name}`);
  dependencies.log(`Products in dev: ${devProducts.length}`);
  dependencies.log(`dev fingerprint:  ${devImport.contentSha256}`);
  dependencies.log(`prod fingerprint: ${prodFingerprint ?? 'none'}`);
  dependencies.log(`Photos to copy to prod: ${photosToCopy.length}`);

  if (prodFingerprint === devImport.contentSha256) {
    dependencies.log('prod is up to date: it publishes the same catalog as dev. Nothing was written.');
    return 0;
  }
  if (!apply) {
    dependencies.log('Dry run: nothing was written. Run again with --apply to promote this catalog to prod.');
    return 0;
  }

  // Asked before the transaction begins, so its 3-minute idle limit is never reached.
  const answer = await dependencies.askConfirmation("Promoting this catalog to prod. Type 'prod' to continue: ");
  if (answer.trim() !== 'prod') {
    dependencies.log('Stopped. prod was not changed.');
    return 1;
  }

  // Before the transaction, so a product never names a photo prod does not have (design D-9, D-13).
  try {
    await copyPhotos(photosToCopy, dependencies);
  } catch (error) {
    if (error instanceof PhotoCopyFailure) {
      dependencies.logError(`The photos could not be copied: ${error.message}. prod was not changed.`);
      return 1;
    }
    const name = error instanceof Error ? error.name : 'unknown error';
    dependencies.logError(`The photos could not be copied. prod was not changed. (${name})`);
    return 1;
  }

  try {
    await prod.inTransaction(async (execute) => {
      const importId = await insertPromotedImport(execute, {
        businessId: prodCatalog.businessId,
        sourceKind: devImport.sourceKind,
        sourceSha256: devImport.sourceSha256,
        model: devImport.model,
        promptVersion: devImport.promptVersion,
        currency: devImport.currency,
        contentSha256: devImport.contentSha256,
        promotedFrom: devImport.importId,
      });
      if (importId === null) {
        throw new RollbackReason('the business is no longer active in prod');
      }
      await replaceProducts(execute, { businessId: prodCatalog.businessId, importId, products: devProducts });
      // The check that makes the copy exact: what prod holds now must give the dev fingerprint.
      const written = await findImportProducts(execute, importId);
      if (contentFingerprint(written) !== devImport.contentSha256) {
        throw new RollbackReason('the products written in prod do not match the dev fingerprint');
      }
    });
  } catch (error) {
    if (error instanceof RollbackReason) {
      dependencies.logError(`The promotion was rolled back: ${error.message}. prod was not changed.`);
      return 1;
    }
    // A database error can quote the failing row, menu values included, so only its name is printed.
    const name = error instanceof Error ? error.name : 'unknown error';
    dependencies.logError(`The promotion failed and was rolled back. prod was not changed. (${name})`);
    return 1;
  }

  dependencies.log(`Promoted to prod: ${devProducts.length} products, fingerprint ${devImport.contentSha256}.`);
  return 0;
}

const dependencies: PromotionDependencies = {
  readStackSettings: readStackSettingsWithAwsCli,
  createDatabase: (settings) =>
    createDataApi(
      { resourceArn: settings.clusterArn, secretArn: settings.secretArn, database: settings.databaseName },
      new RDSDataClient({ region: REGION }),
    ),
  async askConfirmation(question) {
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await terminal.question(question);
    } finally {
      terminal.close();
    }
  },
  photoStorage: createPhotoStorage(runProcess),
  createTemporaryFolder: () => mkdtemp(join(tmpdir(), 'alameda-photos-')),
  removeFolder: (path) => rm(path, { recursive: true, force: true }),
  readFile: (path) => readFile(path),
  log: (line) => console.log(line),
  logError: (line) => console.error(line),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await promoteCatalog(process.argv.slice(2), dependencies);
}
