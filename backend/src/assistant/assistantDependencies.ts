import type { Execute } from '../db/dataApi.ts';
import { findCardRows } from '../repositories/assistantRepository.ts';
import { searchBusinesses, searchProducts } from '../repositories/hybridSearchRepository.ts';
import { createVoyageClient } from '../search/voyageClient.ts';
import type { AssistantDependencies } from './assistantService.ts';

export interface AssistantConnections {
  execute: Execute;
  voyageApiKey: string;
}

/** The real dependencies of a run, the same ones in the Lambda and in the local server (design D-10 and D-33). */
export function createAssistantDependencies({ execute, voyageApiKey }: AssistantConnections): AssistantDependencies {
  return {
    embed: createVoyageClient(voyageApiKey),
    searchBusinesses: (input) => searchBusinesses(execute, input),
    searchProducts: (input) => searchProducts(execute, input),
    findCardRows: (ids) => findCardRows(execute, ids),
  };
}
