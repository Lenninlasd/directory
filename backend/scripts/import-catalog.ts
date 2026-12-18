import { RDSDataClient } from '@aws-sdk/client-rds-data';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDataApi, type DataApi } from '../src/db/dataApi.ts';
import { reviewDraft, type PriceDoubt } from '../src/domain/catalogDoubts.ts';
import type { DraftItem } from '../src/domain/catalogItem.ts';
import { keepPublishedPhotos } from '../src/domain/keptPhotos.ts';
import { checkCatalogFile, formatCatalogProblem, type CatalogFile } from '../src/import/catalogFile.ts';
import {
  findCatalogBusiness,
  findPublicCatalog,
  openDraft,
  type CatalogBusiness,
} from '../src/repositories/catalogRepository.ts';
import { describeError, readStackSettingsWithAwsCli, REGION, type StackSettings } from './migrate.ts';

/**
 * Stores a catalog file exported by catalog-lab as the draft of one active business of `dev`, through the RDS
 * Data API with the developer's AWS credentials (business-catalog spec, "Catalog import command"; add-catalog-api
 * design D-1 and D-11). Each product keeps the photo of the published product with the same category and name
 * ("Photos kept by an import"; add-product-photos design D-25). Without `--apply` it is a dry run. Catalogs reach `prod` only with promote-catalog.
 * The file stays outside the repository, and the command never prints a value of the menu.
 *
 * Usage: node backend/scripts/import-catalog.ts dev <business-id> <file> [--apply]
 */

const USAGE = 'Usage: node backend/scripts/import-catalog.ts dev <business-id> <file> [--apply]';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DOUBT_ORDER: PriceDoubt[] = ['half_name', 'missing_price', 'no_source', 'unverified', 'mismatch', 'unlikely'];

export interface CatalogImportDependencies {
  readStackSettings(stackName: string): Promise<StackSettings>;
  createDatabase(settings: StackSettings): DataApi;
  /** The file's bytes. Throws when it cannot be read. */
  readFile(path: string): Uint8Array;
  log(line: string): void;
  logError(line: string): void;
}

/** A reason to roll back that names no value of the menu, so it can be printed. */
class RollbackReason extends Error {}

/** The summary of a dry run and of an applied file: the business's name, counts, and positions only. */
function summaryLines(business: CatalogBusiness, file: CatalogFile, products: DraftItem[]): string[] {
  const review = reviewDraft(file.products, file.currency);
  const counts = DOUBT_ORDER.map((doubt) => {
    const count = review.doubts.filter((doubts) => doubts.includes(doubt)).length;
    return `${doubt} ${count}`;
  });
  const blocking = review.blockingPositions;
  return [
    `Business: ${business.name}`,
    `Products: ${file.products.length}`,
    `Products keeping a published photo: ${products.filter((product) => product.photo != null).length}`,
    `Doubts: ${counts.join(', ')}`,
    `Products that block publishing: ${blocking.length}${blocking.length > 0 ? ` (positions ${blocking.join(', ')})` : ''}`,
    business.draft === null
      ? 'Open draft: none'
      : `Open draft: one with ${business.draft.productCount} products would be replaced, with its edits`,
  ];
}

/** Runs the command and returns the process exit code. */
export async function importCatalog(args: string[], dependencies: CatalogImportDependencies): Promise<number> {
  const values = args.filter((arg) => !arg.startsWith('--'));
  const options = args.filter((arg) => arg.startsWith('--'));
  const [environment, businessId, path] = values;

  // Design D-11: prod is refused before the file or any database is read.
  if (environment === 'prod') {
    dependencies.logError(
      'Refused: catalogs are imported and reviewed in dev, and reach prod only with promote-catalog.',
    );
    return 1;
  }
  // Wrong arguments read nothing, in any environment (scenario "Wrong arguments").
  if (environment === undefined || businessId === undefined || path === undefined || values.length > 3) {
    dependencies.logError(USAGE);
    return 1;
  }
  if (environment !== 'dev') {
    dependencies.logError(`Unknown environment "${environment}". ${USAGE}`);
    return 1;
  }
  const unknownOption = options.find((option) => option !== '--apply');
  if (unknownOption !== undefined) {
    dependencies.logError(`Unknown option "${unknownOption}". ${USAGE}`);
    return 1;
  }
  if (!UUID.test(businessId)) {
    dependencies.logError(`Refused: "${businessId}" is not a business id. ${USAGE}`);
    return 1;
  }
  const apply = options.includes('--apply');

  let bytes: Uint8Array;
  try {
    bytes = dependencies.readFile(path);
  } catch (error) {
    dependencies.logError(`Cannot read the file: ${describeError(error)}`);
    return 1;
  }

  // The whole file is checked before any environment is read (requirement "All or nothing for catalogs").
  const check = checkCatalogFile(new TextDecoder().decode(bytes));
  if (!check.valid) {
    check.problems.forEach((problem) => dependencies.logError(formatCatalogProblem(problem)));
    const count = check.problems.length;
    dependencies.logError(`Refused: ${count} ${count === 1 ? 'problem' : 'problems'}. Nothing was written.`);
    return 1;
  }
  const { file } = check;

  let database: DataApi;
  let business: CatalogBusiness | null;
  let products: DraftItem[];
  try {
    database = dependencies.createDatabase(await dependencies.readStackSettings('alameda-dev'));
    business = await findCatalogBusiness(database.execute, businessId);
    // Read before the draft is opened (design D-25). `null` only when the business stopped being active, which
    // opening the draft then refuses.
    const published = business === null ? null : await findPublicCatalog(database.execute, businessId);
    products = keepPublishedPhotos(file.products, published?.products ?? []);
  } catch (error) {
    // Reading never quotes a stored value: the repository's errors name the column only.
    dependencies.logError(describeError(error));
    return 1;
  }
  if (business === null) {
    dependencies.logError(`Refused: no active business of dev has the id ${businessId}. Nothing was written.`);
    return 1;
  }

  summaryLines(business, file, products).forEach((line) => dependencies.log(line));
  if (!apply) {
    dependencies.log('Dry run: nothing was written. Run again with --apply to open this draft.');
    return 0;
  }

  let productCount: number;
  try {
    productCount = await database.inTransaction(async (execute) => {
      const opened = await openDraft(execute, { businessId, ...fileRecord(file), products });
      if (opened === null) {
        throw new RollbackReason('the business is no longer active in dev');
      }
      if (opened.productCount !== file.products.length) {
        throw new RollbackReason('the database stored another number of products than the file has');
      }
      return opened.productCount;
    });
  } catch (error) {
    if (error instanceof RollbackReason) {
      dependencies.logError(`The import was rolled back: ${error.message}. Nothing was written.`);
      return 1;
    }
    // A database error can quote the failing row, menu values included, so only its name is printed.
    const name = error instanceof Error ? error.name : 'unknown error';
    dependencies.logError(`The import failed and was rolled back. Nothing was written. (${name})`);
    return 1;
  }

  dependencies.log(`Applied to dev: a draft with ${productCount} products is open for review.`);
  return 0;
}

/** The values of the import record of a checked file. Its products come with their kept photos. */
function fileRecord(file: CatalogFile) {
  return {
    model: file.model,
    promptVersion: file.promptVersion,
    sourceKind: file.sourceKind,
    sourceSha256: file.sourceSha256,
    currency: file.currency,
  };
}

const dependencies: CatalogImportDependencies = {
  readStackSettings: readStackSettingsWithAwsCli,
  createDatabase: (settings) =>
    createDataApi(
      { resourceArn: settings.clusterArn, secretArn: settings.secretArn, database: settings.databaseName },
      new RDSDataClient({ region: REGION }),
    ),
  readFile: (path) => readFileSync(path),
  log: (line) => console.log(line),
  logError: (line) => console.error(line),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await importCatalog(process.argv.slice(2), dependencies);
}
