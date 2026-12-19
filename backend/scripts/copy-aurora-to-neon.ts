import { RDSDataClient } from '@aws-sdk/client-rds-data';
import { fileURLToPath } from 'node:url';
import { createDataApi } from '../src/db/dataApi.ts';
import type { Database, Execute } from '../src/db/database.ts';
import { connectToDatabase, REGION } from './awsParameters.ts';
import { describeError, readStackSettingsWithAwsCli } from './migrate.ts';

/**
 * Copies the rows of `dev` from Aurora to Neon, once (move-database-to-neon design D-10). Temporary: the same change
 * deletes it. Rows keep their ids. Embeddings are left out, and the embeddings command computes them again. Without
 * `--apply` it is a dry run. It prints counts only, never a row.
 *
 * Usage: node backend/scripts/copy-aurora-to-neon.ts [--apply]
 */

const USAGE = 'Usage: node backend/scripts/copy-aurora-to-neon.ts [--apply]';

/** In foreign key order: each table comes after the ones it refers to. */
const TABLES = ['businesses', 'business_imports', 'catalog_imports', 'catalog_import_items', 'products'];

// Keeps each answer well under the 1 MB limit of the Data API.
const PAGE_SIZE = 200;

export interface CopyDependencies {
  connectToAurora(): Promise<Execute>;
  connectToNeon(): Promise<Database>;
  log(line: string): void;
  logError(line: string): void;
}

/** The rows of one table as JSON text. They are never parsed here, so no number loses precision. */
async function readRows(aurora: Execute, table: string): Promise<string[]> {
  const rows: string[] = [];
  let page: Record<string, unknown>[];
  do {
    page = await aurora(
      `SELECT (to_jsonb(source) - 'embedding' - 'embedding_model')::text AS row FROM ${table} AS source ` +
        `ORDER BY id LIMIT ${PAGE_SIZE} OFFSET CAST(:offset AS integer)`,
      { offset: String(rows.length) },
    );
    rows.push(...page.map((record) => String(record.row)));
  } while (page.length === PAGE_SIZE);
  return rows;
}

/** Runs the command and returns the process exit code. */
export async function copyAuroraToNeon(args: string[], dependencies: CopyDependencies): Promise<number> {
  if (args.some((arg) => arg !== '--apply')) {
    dependencies.logError(USAGE);
    return 1;
  }

  let neon: Database;
  const tables: { name: string; rows: string[] }[] = [];
  try {
    neon = await dependencies.connectToNeon();
    for (const name of TABLES) {
      const [record] = await neon.execute(`SELECT count(*)::text AS count FROM ${name}`);
      if (record?.count !== '0') {
        dependencies.logError(`Refused: Neon already has ${record?.count} rows in ${name}. Nothing was written.`);
        return 1;
      }
    }

    const aurora = await dependencies.connectToAurora();
    for (const name of TABLES) {
      tables.push({ name, rows: await readRows(aurora, name) });
    }
  } catch (error) {
    dependencies.logError(describeError(error));
    return 1;
  }

  dependencies.log('Rows of dev in Aurora:');
  tables.forEach(({ name, rows }) => dependencies.log(`  ${name}: ${rows.length}`));
  if (!args.includes('--apply')) {
    dependencies.log('Dry run: nothing was written. Run again with --apply to copy these rows to Neon.');
    return 0;
  }

  try {
    await neon.inTransaction(async (execute) => {
      for (const { name, rows } of tables.filter((table) => table.rows.length > 0)) {
        await execute(
          `INSERT INTO ${name} SELECT * FROM jsonb_populate_recordset(NULL::${name}, CAST(:rows AS jsonb))`,
          { rows: `[${rows.join(',')}]` },
        );
      }
    });
  } catch (error) {
    // A database error can quote a value of the row, so only its name is printed.
    const name = error instanceof Error ? error.name : 'unknown error';
    dependencies.logError(`The copy failed and was rolled back. Nothing was written. (${name})`);
    return 1;
  }

  dependencies.log(
    'Copied to Neon, without embeddings. Run "node backend/scripts/embeddings.ts dev --apply" to compute them.',
  );
  return 0;
}

async function connectToAurora(): Promise<Execute> {
  const settings = await readStackSettingsWithAwsCli('alameda-dev');
  return createDataApi(
    { resourceArn: settings.clusterArn, secretArn: settings.secretArn, database: settings.databaseName },
    new RDSDataClient({ region: REGION }),
  ).execute;
}

const dependencies: CopyDependencies = {
  connectToAurora,
  connectToNeon: () => connectToDatabase('dev'),
  log: (line) => console.log(line),
  logError: (line) => console.error(line),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await copyAuroraToNeon(process.argv.slice(2), dependencies);
}
