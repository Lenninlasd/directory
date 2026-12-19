import { inspect } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { createDatabase, DatabaseError, type DatabaseClient } from '../../src/db/database.ts';

const connectionString = 'postgresql://owner:invented-password@db-pooler.example.com/directory?sslmode=verify-full';

/** Fake driver clients: `queries` lists what all of them ran, and `failures` holds the error of a statement. */
function fakeDriver(failures: Record<string, Error> = {}, rows: Record<string, unknown>[] = []) {
  const queries: Array<[text: string, values: string[]]> = [];
  const clients: Array<{ [Method in keyof DatabaseClient]: ReturnType<typeof vi.fn> }> = [];
  const createClient = vi.fn((_connectionString: string): DatabaseClient => {
    const client = {
      on: vi.fn(),
      connect: vi.fn(async () => {
        if (failures.connect) throw failures.connect;
      }),
      query: vi.fn(async (text: string, values: string[]) => {
        queries.push([text, values]);
        const failure = failures[text];
        if (failure) throw failure;
        return { rows };
      }),
      end: vi.fn(async () => {}),
    };
    clients.push(client);
    return client;
  });
  return { createClient, clients, queries };
}

/** An error as `pg` throws it, with a stored row quoted in `detail`. */
function driverError() {
  return Object.assign(new Error('new row violates check constraint "products_price_check"'), {
    code: '23514',
    detail: 'Failing row contains (private value).',
    where: 'private value',
  });
}

describe('createDatabase', () => {
  it.each([
    ['no sslmode', 'postgresql://owner:invented-password@db.example.com/directory'],
    ['sslmode=require', 'postgresql://owner:invented-password@db.example.com/directory?sslmode=require'],
    ['a second sslmode', `${connectionString}&sslmode=disable`],
    ['something that is not a URL', 'owner:invented-password@db.example.com'],
    ['a URL that cannot be parsed', 'postgresql://owner:invented-password@:bad:port/directory'],
    ['an empty string', ''],
  ])('refuses %s, without quoting the connection string', (_case, refused) => {
    const { createClient } = fakeDriver();
    let error: unknown;

    try {
      createDatabase(refused, createClient);
    } catch (caught) {
      error = caught;
    }

    expect(error).toEqual(new Error('The database connection string must be a URL with sslmode=verify-full'));
    expect(inspect(error, { depth: null })).not.toContain('invented-password');
    expect(createClient).not.toHaveBeenCalled();
  });

  it('opens no connection until the first statement', () => {
    const { createClient } = fakeDriver();

    createDatabase(connectionString, createClient);

    expect(createClient).not.toHaveBeenCalled();
  });
});

describe('execute', () => {
  it('opens a connection, runs the statement with numbered parameters, and closes the connection', async () => {
    const { createClient, clients, queries } = fakeDriver({}, [{ id: 'a' }]);

    const records = await createDatabase(connectionString, createClient).execute('SELECT id FROM t WHERE id = :id', {
      id: 'a',
    });

    expect(records).toEqual([{ id: 'a' }]);
    expect(createClient).toHaveBeenCalledExactlyOnceWith(connectionString);
    expect(queries).toEqual([['SELECT id FROM t WHERE id = $1::text', ['a']]]);
    expect(clients[0]?.connect).toHaveBeenCalledTimes(1);
    expect(clients[0]?.end).toHaveBeenCalledTimes(1);
  });

  it('uses a new connection for each statement', async () => {
    const { createClient, clients } = fakeDriver();
    const database = createDatabase(connectionString, createClient);

    await database.execute('SELECT 1');
    await database.execute('SELECT 2');

    expect(clients).toHaveLength(2);
    expect(clients.every((client) => client.end.mock.calls.length === 1)).toBe(true);
  });

  it('closes the connection when the statement fails, and does not retry', async () => {
    const { createClient, clients, queries } = fakeDriver({ 'SELECT 1': driverError() });

    await expect(createDatabase(connectionString, createClient).execute('SELECT 1')).rejects.toThrow(DatabaseError);

    expect(queries).toHaveLength(1);
    expect(clients).toHaveLength(1);
    expect(clients[0]?.end).toHaveBeenCalledTimes(1);
  });

  it('closes the connection when it cannot connect', async () => {
    const { createClient, clients, queries } = fakeDriver({ connect: new Error('timeout expired') });

    await expect(createDatabase(connectionString, createClient).execute('SELECT 1')).rejects.toThrow('timeout expired');

    expect(queries).toEqual([]);
    expect(clients[0]?.end).toHaveBeenCalledTimes(1);
  });

  it('keeps the message and the code of an error, and drops the detail that quotes a row', async () => {
    const { createClient } = fakeDriver({ 'SELECT 1': driverError() });

    const error: unknown = await createDatabase(connectionString, createClient)
      .execute('SELECT 1')
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      name: 'DatabaseError',
      message: 'new row violates check constraint "products_price_check"',
      code: '23514',
    });
    expect(inspect(error, { depth: null })).not.toContain('private value');
  });

  it('uses the code as the message when the error has none, as when every address refuses the connection', async () => {
    const refused = Object.assign(new AggregateError([new Error('one'), new Error('two')]), { code: 'ECONNREFUSED' });
    const { createClient } = fakeDriver({ connect: refused });

    await expect(createDatabase(connectionString, createClient).execute('SELECT 1')).rejects.toMatchObject({
      name: 'DatabaseError',
      message: 'ECONNREFUSED',
      code: 'ECONNREFUSED',
    });
  });

  it('listens for a lost connection, which would otherwise stop the process', async () => {
    const { createClient, clients } = fakeDriver();

    await createDatabase(connectionString, createClient).execute('SELECT 1');

    expect(clients[0]?.on).toHaveBeenCalledWith('error', expect.any(Function));
  });
});

describe('inTransaction', () => {
  it('begins, runs every statement on one connection, commits, and closes it', async () => {
    const { createClient, clients, queries } = fakeDriver();

    const result = await createDatabase(connectionString, createClient).inTransaction(async (execute) => {
      await execute('CREATE TABLE x (id INT)');
      await execute('INSERT INTO schema_migrations (name) VALUES (:name)', { name: 'x' });
      return 'done';
    });

    expect(result).toBe('done');
    expect(queries).toEqual([
      ['BEGIN', []],
      ['CREATE TABLE x (id INT)', []],
      ['INSERT INTO schema_migrations (name) VALUES ($1::text)', ['x']],
      ['COMMIT', []],
    ]);
    expect(clients).toHaveLength(1);
    expect(clients[0]?.end).toHaveBeenCalledTimes(1);
  });

  it('rolls back and rethrows when a statement fails', async () => {
    const { createClient, clients, queries } = fakeDriver({ 'CREATE TABLE broken (': driverError() });

    await expect(
      createDatabase(connectionString, createClient).inTransaction((execute) => execute('CREATE TABLE broken (')),
    ).rejects.toMatchObject({ name: 'DatabaseError', code: '23514' });

    expect(queries.map(([text]) => text)).toEqual(['BEGIN', 'CREATE TABLE broken (', 'ROLLBACK']);
    expect(clients[0]?.end).toHaveBeenCalledTimes(1);
  });

  it('rolls back and rethrows the same error when the work itself fails', async () => {
    const workError = new Error('The fingerprints differ');
    const { createClient, queries } = fakeDriver();

    await expect(
      createDatabase(connectionString, createClient).inTransaction(async () => {
        throw workError;
      }),
    ).rejects.toBe(workError);

    expect(queries.map(([text]) => text)).toEqual(['BEGIN', 'ROLLBACK']);
  });

  it('rethrows the first error when the rollback fails too, as on a lost connection', async () => {
    const lost = new Error('Connection terminated unexpectedly');
    const { createClient, clients } = fakeDriver({ 'SELECT 1': lost, ROLLBACK: new Error('Client was closed') });

    await expect(
      createDatabase(connectionString, createClient).inTransaction((execute) => execute('SELECT 1')),
    ).rejects.toThrow('Connection terminated unexpectedly');

    expect(clients[0]?.end).toHaveBeenCalledTimes(1);
  });

  it('fails when the commit fails', async () => {
    const { createClient, clients } = fakeDriver({ COMMIT: new Error('Connection terminated unexpectedly') });

    await expect(
      createDatabase(connectionString, createClient).inTransaction(async () => 'done'),
    ).rejects.toThrow('Connection terminated unexpectedly');

    expect(clients[0]?.end).toHaveBeenCalledTimes(1);
  });
});
