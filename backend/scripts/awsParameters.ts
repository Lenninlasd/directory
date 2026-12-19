import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createDatabase, type Database } from '../src/db/database.ts';

/**
 * The secrets that the scripts read from SSM with the AWS CLI and the developer's credentials
 * (move-database-to-neon design D-4). No error holds a value.
 */

export const REGION = 'us-east-1';

/** Runs the AWS CLI and returns what it prints. */
type RunAws = (args: string[]) => Promise<string>;

const runAwsCli: RunAws = async (args) => (await promisify(execFile)('aws', args)).stdout;

/** Why the AWS CLI failed. Its output is left out, since it could hold the value. */
function failureReason(error: unknown): string {
  const stderr = error instanceof Error && 'stderr' in error ? String(error.stderr).trim() : '';
  return stderr || (error instanceof Error ? error.message : String(error));
}

/** Reads the decrypted value of `/alameda/<environment>/<name>`. */
export async function readParameter(environment: string, name: string, runAws: RunAws = runAwsCli): Promise<string> {
  const path = `/alameda/${environment}/${name}`;
  let output: string;
  try {
    output = await runAws([
      'ssm',
      'get-parameter',
      '--name',
      path,
      '--with-decryption',
      '--query',
      'Parameter.Value',
      '--region',
      REGION,
      '--output',
      'text',
    ]);
  } catch (error) {
    throw new Error(`Parameter ${path} could not be read: ${failureReason(error)}`);
  }
  const value = output.trim();
  if (value === '') {
    throw new Error(`Parameter ${path} has no value`);
  }
  return value;
}

/** The database of an environment. */
export async function connectToDatabase(environment: string): Promise<Database> {
  return createDatabase(await readParameter(environment, 'database-url'));
}
