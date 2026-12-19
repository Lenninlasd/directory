import { fileURLToPath } from 'node:url';
import type { Database } from '../src/db/database.ts';
import {
  findBusinessTexts,
  findProductTexts,
  saveEmbedding,
  type EmbeddedTable,
  type RowText,
} from '../src/repositories/embeddingRepository.ts';
import { EMBEDDING_MODEL } from '../src/search/searchSettings.ts';
import { createVoyageClient, EmbeddingFailed, type Embed } from '../src/search/voyageClient.ts';
import { connectToDatabase, readParameter } from './awsParameters.ts';
import { describeError } from './migrate.ts';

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
  /** The database of one environment. */
  connect(environment: string): Promise<Database>;
  /** The Voyage AI key of one environment. */
  readVoyageKey(environment: string): Promise<string>;
  createEmbedder(apiKey: string): Embed;
  log(line: string): void;
  logError(line: string): void;
}

/**
 * Embeds and writes the rows of one table, one batch at a time. Each batch is one transaction, so it uses one
 * connection instead of one per row (move-database-to-neon design D-2), and the batches before a failure stay written.
 */
async function embedRows(database: Database, embed: Embed, table: EmbeddedTable, rows: RowText[]): Promise<void> {
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    const vectors = await embed(
      batch.map((row) => row.text),
      'document',
    );
    await database.inTransaction(async (execute) => {
      // `embed` returns one embedding per text, in the order of the texts.
      for (const [position, embedding] of vectors.entries()) {
        const row = batch[position];
        if (row !== undefined) {
          await saveEmbedding(execute, table, row.id, embedding);
        }
      }
    });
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

  let database: Database;
  let businesses: RowText[];
  let products: RowText[];
  let embed: Embed;
  try {
    database = await dependencies.connect(environment);
    businesses = await findBusinessTexts(database.execute);
    products = await findProductTexts(database.execute);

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
    await embedRows(database, embed, 'businesses', businesses);
    await embedRows(database, embed, 'products', products);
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

const dependencies: EmbeddingsDependencies = {
  connect: connectToDatabase,
  readVoyageKey: (environment) => readParameter(environment, 'voyage-api-key'),
  createEmbedder: (apiKey) => createVoyageClient(apiKey),
  log: (line) => console.log(line),
  logError: (line) => console.error(line),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await embeddings(process.argv.slice(2), dependencies);
}
