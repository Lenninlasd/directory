import { RDSDataClient } from '@aws-sdk/client-rds-data';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { createDataApi, type DataApi } from '../src/db/dataApi.ts';
import { contentFingerprint, type FingerprintProduct } from '../src/domain/catalogFingerprint.ts';
import {
  findImportProducts,
  findPlaceCatalog,
  insertPromotedImport,
  replaceProducts,
  type PlaceCatalog,
  type PublishedImport,
} from '../src/repositories/catalogPromotionRepository.ts';
import { describeError, readStackSettingsWithAwsCli, REGION, type StackSettings } from './migrate.ts';

/**
 * Copies the catalog published in `dev` for one business to `prod`, exactly as it was reviewed (business-catalog
 * spec, "Catalog promotion"; add-catalog-api design D-9 and D-10). The business is named by its Google place id,
 * the only id it has in both environments. It writes in one `prod` transaction, reads the products back, and
 * rolls back unless their fingerprint is the `dev` one. Without `--apply` it is a dry run. It never prints a value
 * of the menu, only the business's name, counts, and fingerprints.
 *
 * Usage: node backend/scripts/promote-catalog.ts <google-place-id> [--apply]
 */

const USAGE = 'Usage: node backend/scripts/promote-catalog.ts <google-place-id> [--apply]';

export interface PromotionDependencies {
  readStackSettings(stackName: string): Promise<StackSettings>;
  createDatabase(settings: StackSettings): DataApi;
  /** Asks a question in the terminal and returns the answer. */
  askConfirmation(question: string): Promise<string>;
  log(line: string): void;
  logError(line: string): void;
}

/** A reason to roll back that names no value of the menu, so it can be printed. */
class RollbackReason extends Error {}

interface Plan {
  prod: DataApi;
  devCatalog: PlaceCatalog;
  devImport: PublishedImport;
  devProducts: FingerprintProduct[];
  prodCatalog: PlaceCatalog;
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
  return { prod, devCatalog, devImport, devProducts, prodCatalog };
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

  const { prod, devCatalog, devImport, devProducts, prodCatalog } = plan;
  const prodFingerprint = prodCatalog.latestImport?.contentSha256 ?? null;
  dependencies.log(`Business: ${devCatalog.name}`);
  dependencies.log(`Products in dev: ${devProducts.length}`);
  dependencies.log(`dev fingerprint:  ${devImport.contentSha256}`);
  dependencies.log(`prod fingerprint: ${prodFingerprint ?? 'none'}`);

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
  log: (line) => console.log(line),
  logError: (line) => console.error(line),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await promoteCatalog(process.argv.slice(2), dependencies);
}
