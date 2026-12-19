import { inspect } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { readParameter } from '../../scripts/awsParameters.ts';

describe('readParameter', () => {
  it.each(['dev', 'prod'])('reads the decrypted parameter of %s', async (environment) => {
    const runAws = vi.fn(async (_args: string[]) => 'invented-value\n');

    expect(await readParameter(environment, 'database-url', runAws)).toBe('invented-value');

    const args = runAws.mock.calls[0]?.[0] ?? [];
    expect(args.slice(0, 2)).toEqual(['ssm', 'get-parameter']);
    expect(args[args.indexOf('--name') + 1]).toBe(`/alameda/${environment}/database-url`);
    expect(args[args.indexOf('--region') + 1]).toBe('us-east-1');
    expect(args).toContain('--with-decryption');
  });

  it('names the parameter and the reason when it cannot be read, and never its value', async () => {
    const failure = Object.assign(new Error('Command failed'), {
      stderr: '\naws: [ERROR]: Your session has expired.\n',
      stdout: 'invented-value',
    });
    const error: unknown = await readParameter('dev', 'database-url', async () => {
      throw failure;
    }).catch((caught: unknown) => caught);

    expect(error).toEqual(
      new Error('Parameter /alameda/dev/database-url could not be read: aws: [ERROR]: Your session has expired.'),
    );
    expect(inspect(error, { depth: null })).not.toContain('invented-value');
  });

  it('gives the reason when the AWS CLI is not installed', async () => {
    await expect(
      readParameter('dev', 'database-url', async () => {
        throw Object.assign(new Error('spawn aws ENOENT'), { stderr: '' });
      }),
    ).rejects.toThrow('Parameter /alameda/dev/database-url could not be read: spawn aws ENOENT');
  });

  it('refuses an empty value', async () => {
    await expect(readParameter('prod', 'database-url', async () => '\n')).rejects.toThrow(
      'Parameter /alameda/prod/database-url has no value',
    );
  });
});
