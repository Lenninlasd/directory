import { SSMClient } from '@aws-sdk/client-ssm';
import type { Writable } from 'node:stream';
import { createAssistantDependencies } from '../assistant/assistantDependencies.ts';
import { parseAssistantRequest } from '../assistant/assistantRequest.ts';
import { runAssistant, type AssistantDependencies } from '../assistant/assistantService.ts';
import { createDatabase } from '../db/database.ts';
import { requireVariable } from './requireVariable.ts';
import { readSecureParameter } from './secureParameter.ts';

/**
 * Lambda entry of `POST /assistant`, for API Gateway REST API events, with a streamed response (add-directory-assistant
 * design D-9 and D-21). It contains no business rules.
 */

/** The part of the event that this handler reads. */
interface AssistantHttpEvent {
  body: string | null;
  isBase64Encoded: boolean;
}

/** Creates the dependencies of a run. The signal aborts when the visitor leaves. */
type CreateDependencies = (visitorLeft: AbortSignal) => Promise<AssistantDependencies>;

function readBody({ body, isBase64Encoded }: AssistantHttpEvent): string {
  return Buffer.from(body ?? '', isBase64Encoded ? 'base64' : 'utf8').toString('utf8');
}

function startResponse(stream: Writable, statusCode: number, contentType: string): Writable {
  return awslambda.HttpResponseStream.from(stream, {
    statusCode,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': requireVariable(process.env, 'FRONTEND_ORIGIN'),
    },
  });
}

export function createAssistantHandler(createDependencies: CreateDependencies) {
  return async (event: AssistantHttpEvent, stream: Writable): Promise<void> => {
    const request = parseAssistantRequest(readBody(event));
    if (request === null) {
      // Through `write`: the runtime sends the status and headers before the first write, and `end(chunk)` skips them.
      startResponse(stream, 400, 'application/json').write(JSON.stringify({ error: 'invalid_request' }));
      stream.end();
      return;
    }

    const visitorLeft = new AbortController();
    stream.on('close', () => visitorLeft.abort());
    stream.on('error', () => visitorLeft.abort());
    const dependencies = await createDependencies(visitorLeft.signal);
    const response = startResponse(stream, 200, 'application/x-ndjson');
    await runAssistant(request, dependencies, (assistantEvent) => response.write(`${JSON.stringify(assistantEvent)}\n`));
    response.end();
  };
}

/** Reads the connection string and the keys on every request, so no state is kept between invocations (AGENTS.md). */
async function createRealDependencies(visitorLeft: AbortSignal): Promise<AssistantDependencies> {
  const ssmClient = new SSMClient({});
  const [connectionString, voyageApiKey, anthropicApiKey] = await Promise.all([
    readSecureParameter(ssmClient, process.env, 'DATABASE_URL_PARAMETER'),
    readSecureParameter(ssmClient, process.env, 'VOYAGE_API_KEY_PARAMETER'),
    readSecureParameter(ssmClient, process.env, 'ANTHROPIC_API_KEY_PARAMETER'),
  ]);
  const { execute } = createDatabase(connectionString);
  return createAssistantDependencies({ execute, voyageApiKey, anthropicApiKey }, visitorLeft);
}

export const handler = awslambda.streamifyResponse(createAssistantHandler(createRealDependencies));
