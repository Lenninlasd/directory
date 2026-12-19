import Anthropic from '@anthropic-ai/sdk';
import type { Execute } from '../db/database.ts';
import { findBusiness, findCardRows, listBusinesses } from '../repositories/assistantRepository.ts';
import { searchBusinesses, searchProducts } from '../repositories/hybridSearchRepository.ts';
import { createVoyageClient } from '../search/voyageClient.ts';
import type { AssistantDependencies, StreamModel } from './assistantService.ts';

export interface AssistantConnections {
  execute: Execute;
  voyageApiKey: string;
  anthropicApiKey: string;
}

function createStreamModel(apiKey: string, visitorLeft: AbortSignal): StreamModel {
  const client = new Anthropic({ apiKey });
  return (request, { timeout, onText }) =>
    // The SDK's own `timeout` ends when the answer starts, so a signal limits the whole call.
    client.messages
      .stream(request, { signal: AbortSignal.any([visitorLeft, AbortSignal.timeout(timeout)]) })
      .on('text', onText)
      .finalMessage();
}

/**
 * The real dependencies of a run, the same ones in the Lambda and in the local server (design D-10 and D-33). The
 * signal aborts when the visitor leaves.
 */
export function createAssistantDependencies(
  { execute, voyageApiKey, anthropicApiKey }: AssistantConnections,
  visitorLeft: AbortSignal,
): AssistantDependencies {
  return {
    embed: createVoyageClient(voyageApiKey),
    searchBusinesses: (input) => searchBusinesses(execute, input),
    searchProducts: (input) => searchProducts(execute, input),
    listBusinesses: (category) => listBusinesses(execute, category),
    findBusiness: (id) => findBusiness(execute, id),
    findCardRows: (ids) => findCardRows(execute, ids),
    streamModel: createStreamModel(anthropicApiKey, visitorLeft),
    now: () => new Date(),
    isClosed: () => visitorLeft.aborted,
    log: (line) => console.log(JSON.stringify(line)),
  };
}
