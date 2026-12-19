import { Client } from 'pg';
import { toPositionalSql } from './positionalSql.ts';

/** The part of a `pg` client this module uses, so tests can pass a fake. */
export interface DatabaseClient {
  on(event: 'error', listener: (error: Error) => void): unknown;
  connect(): Promise<unknown>;
  query(text: string, values: string[]): Promise<{ rows: Record<string, unknown>[] }>;
  end(): Promise<void>;
}

/** Runs one SQL statement with optional named parameters (`:name` in the SQL). */
export type Execute = (sql: string, parameters?: Record<string, string>) => Promise<Record<string, unknown>[]>;

export interface Database {
  /** Runs one statement on its own connection. */
  execute: Execute;
  /** Runs `work` in one transaction: commits if it resolves, rolls back and rethrows if it fails. */
  inTransaction<T>(work: (execute: Execute) => Promise<T>): Promise<T>;
}

/** So a database that does not answer fails before the API function's 10-second timeout (design D-6). */
const CONNECTION_TIMEOUT_MILLISECONDS = 5000;

/**
 * A failed connection or statement, with PostgreSQL's message and error code only. The error of `pg` also has a
 * `detail` that can quote a stored row, private fields included, so it is not kept (move-database-to-neon design D-7).
 */
export class DatabaseError extends Error {
  override readonly name = 'DatabaseError';
  readonly code: string | undefined;

  constructor(error: unknown) {
    const code = error instanceof Error && 'code' in error ? String(error.code) : undefined;
    const message = error instanceof Error ? error.message : String(error);
    // Node gives no message when every address of a host refuses the connection, only a code.
    super(message || code);
    this.code = code;
  }
}

function createPgClient(connectionString: string): DatabaseClient {
  return new Client({ connectionString, connectionTimeoutMillis: CONNECTION_TIMEOUT_MILLISECONDS });
}

/** Whether the string asks for the server's certificate to be checked (design D-5). */
function checksCertificate(connectionString: string): boolean {
  if (!URL.canParse(connectionString)) {
    return false;
  }
  const modes = new URL(connectionString).searchParams.getAll('sslmode');
  return modes.length === 1 && modes[0] === 'verify-full';
}

async function runStatement(client: DatabaseClient, sql: string, parameters: Record<string, string> = {}) {
  const { text, values } = toPositionalSql(sql, parameters);
  try {
    return (await client.query(text, values)).rows;
  } catch (error) {
    throw new DatabaseError(error);
  }
}

/**
 * The database behind a connection string. Each statement, or each transaction, opens a connection and closes it, so
 * nothing is kept between Lambda invocations (design D-2). The string holds the password, so no error quotes it.
 */
export function createDatabase(
  connectionString: string,
  createClient: (connectionString: string) => DatabaseClient = createPgClient,
): Database {
  if (!checksCertificate(connectionString)) {
    throw new Error('The database connection string must be a URL with sslmode=verify-full');
  }

  async function withConnection<T>(work: (client: DatabaseClient) => Promise<T>): Promise<T> {
    const client = createClient(connectionString);
    // A connection lost between two statements emits this event, which stops the process if nothing listens. The next
    // statement fails with its own error, so there is nothing to do here.
    client.on('error', () => {});
    try {
      await client.connect().catch((error: unknown) => {
        throw new DatabaseError(error);
      });
      return await work(client);
    } finally {
      await client.end();
    }
  }

  return {
    execute: (sql, parameters) => withConnection((client) => runStatement(client, sql, parameters)),

    inTransaction: (work) =>
      withConnection(async (client) => {
        await runStatement(client, 'BEGIN');
        try {
          const result = await work((sql, parameters) => runStatement(client, sql, parameters));
          await runStatement(client, 'COMMIT');
          return result;
        } catch (error) {
          // Closing the connection also rolls back, so a failed rollback must not hide the first error.
          await runStatement(client, 'ROLLBACK').catch(() => {});
          throw error;
        }
      }),
  };
}
