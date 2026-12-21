import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { DatabaseError } from '../src/db/database.ts';
import { toStoreName } from '../src/domain/storeName.ts';
import {
  findStoreNameBusiness,
  findStoreNameHolder,
  removeStoreName,
  writeStoreName,
  type StoreNameBusiness,
} from '../src/repositories/storeNameRepository.ts';
import { connectToDatabase } from './awsParameters.ts';
import { describeError } from './migrate.ts';

export type { StoreNameBusiness };

/**
 * Sets, changes, or removes the store name of one active business in one environment (business-catalog spec, "Store
 * name command"; add-store-slugs design D-4). The business is named by its Google place id, the only id it has in
 * both environments. Without `--apply` it is a dry run, and with it `prod` asks to type `prod` first. It prints only
 * the business's name and store names, never an id.
 *
 * Usage: node backend/scripts/set-store-name.ts <dev|prod> <google-place-id> (<name> | --remove) [--apply]
 */

const ENVIRONMENTS = ['dev', 'prod'];
const OPTIONS = ['--apply', '--remove'];
const USAGE = 'Usage: node backend/scripts/set-store-name.ts <dev|prod> <google-place-id> (<name> | --remove) [--apply]';
const RULES =
  '1 to 30 letters from a to z, digits, periods, or underscores, with no period at the start or the end ' +
  'and no two periods together (the rules of an Instagram username)';
/** PostgreSQL's code for a unique violation. */
const UNIQUE_VIOLATION = '23505';

/** The reads and writes of the command in one environment. */
export interface StoreNameDatabase {
  findBusiness(googlePlaceId: string): Promise<StoreNameBusiness | null>;
  findHolder(storeName: string): Promise<{ id: string; name: string } | null>;
  write(businessId: string, storeName: string): Promise<boolean>;
  remove(businessId: string): Promise<boolean>;
}

export interface SetStoreNameDependencies {
  connect(environment: string): Promise<StoreNameDatabase>;
  /** Asks a question in the terminal and returns the answer. */
  askConfirmation(question: string): Promise<string>;
  log(line: string): void;
  logError(line: string): void;
}

interface Request {
  environment: string;
  placeId: string;
  /** The name as it is stored, or `null` to remove it. */
  newName: string | null;
  apply: boolean;
}

/** Reads the arguments. Returns the request, or the line to print when they are wrong. */
function readRequest(args: string[]): Request | string {
  const values = args.filter((arg) => !arg.startsWith('--'));
  const options = args.filter((arg) => arg.startsWith('--'));
  const unknownOption = options.find((option) => !OPTIONS.includes(option));
  if (unknownOption !== undefined) {
    return `Unknown option "${unknownOption}". ${USAGE}`;
  }
  const remove = options.includes('--remove');
  const [environment, placeId, typedName] = values;
  if (environment === undefined || !ENVIRONMENTS.includes(environment)) {
    return USAGE;
  }
  if (placeId === undefined || placeId.trim() === '') {
    return USAGE;
  }
  // Exactly one of a name and --remove.
  if (values.length !== (remove ? 2 : 3)) {
    return USAGE;
  }
  const apply = options.includes('--apply');
  if (typedName === undefined) {
    return { environment, placeId, newName: null, apply };
  }
  const newName = toStoreName(typedName);
  if (newName === null) {
    return `Refused: "${typedName}" is not a valid store name: ${RULES}. Nothing was written.`;
  }
  return { environment, placeId, newName, apply };
}

/** Runs the command and returns the process exit code. */
export async function setStoreName(args: string[], dependencies: SetStoreNameDependencies): Promise<number> {
  // Wrong arguments and invalid names read nothing, in any environment.
  const request = readRequest(args);
  if (typeof request === 'string') {
    dependencies.logError(request);
    return 1;
  }
  const { environment, placeId, newName, apply } = request;

  let database: StoreNameDatabase;
  let business: StoreNameBusiness | null;
  let holder: { id: string; name: string } | null = null;
  try {
    database = await dependencies.connect(environment);
    business = await database.findBusiness(placeId);
    if (business !== null && newName !== null && newName !== business.storeName) {
      holder = await database.findHolder(newName);
    }
  } catch (error) {
    // Reading never quotes a stored value: the repository's errors name the column only.
    dependencies.logError(describeError(error));
    return 1;
  }
  if (business === null) {
    dependencies.logError(`Refused: no active business of ${environment} has that place id. Nothing was written.`);
    return 1;
  }

  const oldName = business.storeName;
  dependencies.log(`Business: ${business.name}`);
  dependencies.log(`Current store name: ${oldName ?? 'none'}`);
  dependencies.log(`New store name: ${newName ?? 'none'}`);
  dependencies.log(`Published catalog: ${business.hasCatalog ? 'yes' : 'no'}`);

  if (newName === oldName) {
    dependencies.log(
      newName === null
        ? `${business.name} has no store name already. Nothing was written.`
        : `${business.name} already has the store name ${newName}. Nothing was written.`,
    );
    return 0;
  }
  if (holder !== null) {
    dependencies.logError(`Refused: the store name ${newName} belongs to ${holder.name}. Nothing was written.`);
    return 1;
  }
  if (oldName !== null) {
    dependencies.log(`Warning: the address /store/${oldName} will stop working.`);
  }
  if (newName !== null && !business.hasCatalog) {
    dependencies.log(`${business.name} has no published catalog: its store page appears once a catalog is published.`);
  }
  if (!apply) {
    dependencies.log('Dry run: nothing was written. Run again with --apply to write it.');
    return 0;
  }

  if (environment === 'prod') {
    const answer = await dependencies.askConfirmation("Setting the store name in prod. Type 'prod' to continue: ");
    if (answer.trim() !== 'prod') {
      dependencies.log('Stopped. prod was not changed.');
      return 1;
    }
  }

  let written: boolean;
  try {
    written = newName === null ? await database.remove(business.id) : await database.write(business.id, newName);
  } catch (error) {
    if (error instanceof DatabaseError && error.code === UNIQUE_VIOLATION) {
      dependencies.logError(`Refused: another business took the store name ${newName} just now. Nothing was written.`);
      return 1;
    }
    // A database error can quote the failing row, so only its name and code are printed.
    const name = error instanceof Error ? error.name : 'unknown error';
    const code = error instanceof DatabaseError && error.code !== undefined ? ` ${error.code}` : '';
    dependencies.logError(`The store name could not be written. (${name}${code})`);
    return 1;
  }
  if (!written) {
    dependencies.logError(`Refused: the business is no longer active in ${environment}. Nothing was written.`);
    return 1;
  }

  dependencies.log(
    newName === null
      ? `Done: ${business.name} has no store name, so its store page is at the address with its id again.`
      : `Done: the store name of ${business.name} is ${newName}, so its store page is at /store/${newName}.`,
  );
  return 0;
}

const dependencies: SetStoreNameDependencies = {
  async connect(environment) {
    const { execute } = await connectToDatabase(environment);
    return {
      findBusiness: (googlePlaceId) => findStoreNameBusiness(execute, googlePlaceId),
      findHolder: (storeName) => findStoreNameHolder(execute, storeName),
      write: (businessId, storeName) => writeStoreName(execute, businessId, storeName),
      remove: (businessId) => removeStoreName(execute, businessId),
    };
  },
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
  process.exitCode = await setStoreName(process.argv.slice(2), dependencies);
}
