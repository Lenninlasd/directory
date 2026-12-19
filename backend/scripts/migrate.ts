import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  countStatements,
  runMigrations,
  type MigrationDatabase,
  type MigrationFile,
} from '../src/migrations/runMigrations.ts';
import { connectToDatabase } from './awsParameters.ts';

/**
 * Applies `backend/migrations/*.sql` to the database of one environment, with the connection string that the
 * developer's AWS credentials can read (infrastructure spec, "Database migrations"). `--seed` also runs the `dev` seed.
 *
 * Usage: node backend/scripts/migrate.ts <dev|prod> [--seed]
 */

const ENVIRONMENTS = ['dev', 'prod'];
const USAGE = 'Usage: node backend/scripts/migrate.ts <dev|prod> [--seed]';

export interface MigrateDependencies {
  connect(environment: string): Promise<MigrationDatabase>;
  readMigrationFiles(): MigrationFile[];
  readSeedFile(): MigrationFile;
  log(line: string): void;
  logError(line: string): void;
}

/** The error message plus the messages of its causes, for example the SQL error behind a failed migration. */
export function describeError(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;
  while (current !== undefined) {
    messages.push(current instanceof Error ? current.message : String(current));
    current = current instanceof Error ? current.cause : undefined;
  }
  return messages.join(': ');
}

/** Runs the command and returns the process exit code. */
export async function migrate(args: string[], dependencies: MigrateDependencies): Promise<number> {
  const [environment, ...options] = args;

  if (environment === undefined) {
    dependencies.logError(USAGE);
    return 1;
  }
  if (!ENVIRONMENTS.includes(environment)) {
    dependencies.logError(`Unknown environment "${environment}". ${USAGE}`);
    return 1;
  }
  const unknownOption = options.find((option) => option !== '--seed');
  if (unknownOption !== undefined) {
    dependencies.logError(`Unknown option "${unknownOption}". ${USAGE}`);
    return 1;
  }
  const seed = options.includes('--seed');
  if (seed && environment !== 'dev') {
    dependencies.logError('--seed is only allowed for dev (spec 002 AC-7.3)');
    return 1;
  }

  try {
    const database = await dependencies.connect(environment);

    const applied = await runMigrations(database, dependencies.readMigrationFiles());
    if (applied.length === 0) {
      dependencies.log('No pending migrations');
    }
    applied.forEach((name) => dependencies.log(`Applied ${name}`));

    if (seed) {
      const seedFile = dependencies.readSeedFile();
      const statements = countStatements(seedFile.sql);
      if (statements !== 1) {
        throw new Error(`Seed ${seedFile.name} must contain exactly one SQL statement, found ${statements}`);
      }
      await database.execute(seedFile.sql);
      dependencies.log(`Seeded ${seedFile.name}`);
    }
    return 0;
  } catch (error) {
    dependencies.logError(describeError(error));
    return 1;
  }
}

const backendDirectory = join(import.meta.dirname, '..');

function readSqlFile(path: string): MigrationFile {
  return { name: path.split('/').at(-1) ?? path, sql: readFileSync(path, 'utf8') };
}

const dependencies: MigrateDependencies = {
  connect: connectToDatabase,
  readMigrationFiles: () =>
    readdirSync(join(backendDirectory, 'migrations'))
      .filter((file) => file.endsWith('.sql'))
      .map((file) => readSqlFile(join(backendDirectory, 'migrations', file))),
  readSeedFile: () => readSqlFile(join(backendDirectory, 'seeds', 'dev_businesses.sql')),
  log: (line) => console.log(line),
  logError: (line) => console.error(line),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await migrate(process.argv.slice(2), dependencies);
}
