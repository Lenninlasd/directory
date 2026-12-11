import { RDSDataClient } from '@aws-sdk/client-rds-data';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createDataApi, type Execute } from '../src/db/dataApi.ts';
import {
  findBusinessTexts,
  findProductTexts,
  saveEmbedding,
  type EmbeddedTable,
  type RowText,
} from '../src/repositories/embeddingRepository.ts';
import { EMBEDDING_MODEL } from '../src/search/searchSettings.ts';
import { createVoyageClient, EmbeddingFailed, type Embed } from '../src/search/voyageClient.ts';
import { describeError, readStackSettingsWithAwsCli, REGION, type StackSettings } from './migrate.ts';

/**
 * Recomputes every embedding of one environment, with the developer's AWS credentials (semantic-search spec,
 * "Embeddings command"; add-directory-assistant design D-7). Without `--apply` it is a dry run. It prints counts
 * only, never a text, an embedding, or the key of Voyage AI.
 *
 * Usage: node backend/scripts/embeddings.ts <dev|prod> [--apply]
 */

const ENVIRONMENTS = ['dev', 'prod'];
const USAGE = 'Usage: node backend/scripts/embeddings.ts <dev|prod> [--apply]';

// Voyage AI allows 1,000 texts per request (design D-7).
const BATCH_SIZE = 128;

export interface EmbeddingsDependencies {
  readStackSettings(stackName: string): Promise<StackSettings>;
  connect(settings: StackSettings): Execute;
  /** The Voyage AI key of one environment. */
  readVoyageKey(environment: string): Promise<string>;
  createEmbedder(apiKey: string): Embed;
  log(line: string): void;
  logError(line: string): void;
}

/** Embeds and writes the rows of one table, one batch at a time. */
async function embedRows(execute: Execute, embed: Embed, table: EmbeddedTable, rows: RowText[]): Promise<void> {
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    const vectors = await embed(
      batch.map((row) => row.text),
      'document',
    );
    // `embed` returns one embedding per text, in the order of the texts.
    for (const [position, embedding] of vectors.entries()) {
      const row = batch[position];
      if (row !== undefined) {
        await saveEmbedding(execute, table, row.id, embedding);
      }
    }
  }
}

/** Runs the command and returns the process exit code. */
export async function embeddings(args: string[], dependencies: EmbeddingsDependencies): Promise<number> {
  const [environment, ...options] = args;

  // Wrong arguments read nothing, in any environment (scenario "Wrong arguments").
  if (environment === undefined) {
    dependencies.logError(USAGE);
    return 1;
  }
  if (!ENVIRONMENTS.includes(environment)) {
    dependencies.logError(`Unknown environment "${environment}". ${USAGE}`);
    return 1;
  }
  const unknownOption = options.find((option) => option !== '--apply');
  if (unknownOption !== undefined) {
    dependencies.logError(`Unknown option "${unknownOption}". ${USAGE}`);
    return 1;
  }

  let execute: Execute;
  let businesses: RowText[];
  let products: RowText[];
  let embed: Embed;
  try {
    execute = dependencies.connect(await dependencies.readStackSettings(`alameda-${environment}`));
    businesses = await findBusinessTexts(execute);
    products = await findProductTexts(execute);

    dependencies.log(`Embeddings for ${environment}, with ${EMBEDDING_MODEL}:`);
    dependencies.log(`  Businesses: ${businesses.length}`);
    dependencies.log(`  Products: ${products.length}`);
    if (!options.includes('--apply')) {
      dependencies.log('Dry run: no text was sent and nothing was written. Run again with --apply to compute them.');
      return 0;
    }
    embed = dependencies.createEmbedder(await dependencies.readVoyageKey(environment));
  } catch (error) {
    // Reading never quotes a stored value: the repository's errors name the column only.
    dependencies.logError(describeError(error));
    return 1;
  }

  try {
    await embedRows(execute, embed, 'businesses', businesses);
    await embedRows(execute, embed, 'products', products);
  } catch (error) {
    if (error instanceof EmbeddingFailed) {
      // Its message holds the HTTP status only.
      dependencies.logError(error.message);
    } else {
      // A database error can quote the embedding, so only its name is printed.
      const name = error instanceof Error ? error.name : 'unknown error';
      dependencies.logError(`The embeddings could not be written. (${name})`);
    }
    dependencies.logError('Stopped. Some rows may have no new embedding. Run the command again to complete every row.');
    return 1;
  }

  dependencies.log(
    `Wrote the embeddings of ${businesses.length} businesses and ${products.length} products in ${environment}.`,
  );
  return 0;
}

/** The database of a stack, through the Data API. Also used by assistantLocal.ts. */
export function connectWithDataApi(settings: StackSettings): Execute {
  return createDataApi(
    { resourceArn: settings.clusterArn, secretArn: settings.secretArn, database: settings.databaseName },
    new RDSDataClient({ region: REGION }),
  ).execute;
}

/** Reads an API key of one environment with the developer's credentials. Also used by assistantLocal.ts. */
export async function readApiKeyWithAwsCli(
  environment: string,
  name: 'voyage-api-key' | 'anthropic-api-key',
): Promise<string> {
  const { stdout } = await promisify(execFile)('aws', [
    'ssm',
    'get-parameter',
    '--name',
    `/alameda/${environment}/${name}`,
    '--with-decryption',
    '--query',
    'Parameter.Value',
    '--region',
    REGION,
    '--output',
    'text',
  ]);
  return stdout.trim();
}

const dependencies: EmbeddingsDependencies = {
  readStackSettings: readStackSettingsWithAwsCli,
  connect: connectWithDataApi,
  readVoyageKey: (environment) => readApiKeyWithAwsCli(environment, 'voyage-api-key'),
  createEmbedder: (apiKey) => createVoyageClient(apiKey),
  log: (line) => console.log(line),
  logError: (line) => console.error(line),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await embeddings(process.argv.slice(2), dependencies);
}
