import { GetParameterCommand } from '@aws-sdk/client-ssm';
import { requireVariable } from './requireVariable.ts';

/** The part of `SSMClient` this module uses, so tests can pass a fake. */
export interface ParameterClient {
  send(command: GetParameterCommand): Promise<{ Parameter?: { Value?: string } }>;
}

/**
 * Reads the `SecureString` parameter whose name is in the environment variable `variableName`,
 * decrypted (design D-8). It is called on each request that needs it, so nothing is cached and a
 * rotated key is used by the next request. Errors name the parameter, never its value.
 */
export async function readSecureParameter(
  client: ParameterClient,
  environment: Record<string, string | undefined>,
  variableName: string,
): Promise<string> {
  const name = requireVariable(environment, variableName);
  const { Parameter } = await client.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  if (Parameter?.Value === undefined) {
    throw new Error(`Parameter ${name} has no value`);
  }
  return Parameter.Value;
}
