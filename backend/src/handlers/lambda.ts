import Anthropic from '@anthropic-ai/sdk';
import { RDSDataClient } from '@aws-sdk/client-rds-data';
import { SSMClient } from '@aws-sdk/client-ssm';
import serverless from 'serverless-http';
import { createApp, type CatalogRouteDependencies, type EditingDependencies } from '../app.ts';
import { createDataApi, readDataApiConfig, type Execute } from '../db/dataApi.ts';
import type { CallModel } from '../interpretation/openingHoursInterpretation.ts';
import {
  findActiveBusinessOpeningHours,
  findActiveBusinessRows,
  updateActiveBusinessClosedOn,
  updateActiveBusinessOpeningHours,
} from '../repositories/businessRepository.ts';
import {
  findCatalogBusiness,
  findDraft,
  findPublicCatalog,
  findPublishedCatalog,
  publishDraft,
  saveDraftItem,
  savePublishedPhoto,
} from '../repositories/catalogRepository.ts';
import { listActiveBusinesses, type FindActiveBusinessRows } from '../services/businessService.ts';
import { saveBusinessClosedToday } from '../services/closedTodayService.ts';
import {
  publishCatalogDraft,
  readCatalogDraft,
  readPublicCatalog,
  saveCatalogDraftItem,
  updateProductPhoto,
  type CatalogDependencies,
} from '../services/catalogService.ts';
import { interpretBusinessOpeningHours, saveBusinessOpeningHours } from '../services/openingHoursService.ts';
import { readSecureParameter } from './secureParameter.ts';

export interface HandlerDependencies {
  findRows: FindActiveBusinessRows;
  logError: (error: unknown) => void;
  editing: EditingDependencies;
  /** The business catalog routes (business-catalog spec). The exported `handler` always passes them. */
  catalog?: CatalogRouteDependencies;
}

/** Lambda entry for API Gateway HTTP API events. It contains no business rules. */
export function createHandler({ findRows, logError, editing, catalog }: HandlerDependencies) {
  const app = createApp({
    listBusinesses: () => listActiveBusinesses(findRows),
    logError,
    editing,
    ...(catalog === undefined ? {} : { catalog }),
  });
  return serverless(app);
}

/**
 * The Anthropic client for one request (design D-11): a 7-second timeout and no retries, so a slow
 * model gives a clean `503` before the 10-second Lambda timeout.
 */
export function createAnthropicClient(apiKey: string): Anthropic {
  return new Anthropic({ apiKey, timeout: 7000, maxRetries: 0 });
}

/**
 * Reads the configuration and creates each client on every request, so no state is kept between
 * invocations (AGENTS.md) and configuration errors reach the error handler as `internal_error`.
 */
const executeThroughDataApi: Execute = (sql, parameters) =>
  createDataApi(readDataApiConfig(process.env), new RDSDataClient({})).execute(sql, parameters);

async function findRowsThroughDataApi() {
  return findActiveBusinessRows(executeThroughDataApi);
}

function readParameter(variableName: string): Promise<string> {
  return readSecureParameter(new SSMClient({}), process.env, variableName);
}

function createCallModel(apiKey: string): CallModel {
  const client = createAnthropicClient(apiKey);
  return (params) => client.messages.create(params);
}

/** The catalog repository through the Data API. Each call is one statement, so the role needs no transaction. */
const catalogRepository: CatalogDependencies = {
  findPublicCatalog: (businessId) => findPublicCatalog(executeThroughDataApi, businessId),
  findCatalogBusiness: (businessId) => findCatalogBusiness(executeThroughDataApi, businessId),
  findDraft: (businessId) => findDraft(executeThroughDataApi, businessId),
  saveDraftItem: (businessId, position, fields) => saveDraftItem(executeThroughDataApi, businessId, position, fields),
  publishDraft: (publication) => publishDraft(executeThroughDataApi, publication),
  findPublishedCatalog: (businessId) => findPublishedCatalog(executeThroughDataApi, businessId),
  savePublishedPhoto: (update) => savePublishedPhoto(executeThroughDataApi, update),
};

export const handler = createHandler({
  findRows: findRowsThroughDataApi,
  // Each failure with its cause, for CloudWatch. It never receives headers, keys, or request text.
  logError: (error) => console.error('Request failed', error),
  editing: {
    readAdminKey: () => readParameter('ADMIN_KEY_PARAMETER'),
    interpretBusinessOpeningHours: (input) =>
      interpretBusinessOpeningHours(input, {
        findOpeningHours: (id) => findActiveBusinessOpeningHours(executeThroughDataApi, id),
        readAnthropicApiKey: () => readParameter('ANTHROPIC_API_KEY_PARAMETER'),
        createCallModel,
      }),
    saveBusinessOpeningHours: (input) =>
      saveBusinessOpeningHours(input, {
        updateOpeningHours: (id, openingHoursJson) =>
          updateActiveBusinessOpeningHours(executeThroughDataApi, id, openingHoursJson),
      }),
    saveBusinessClosedToday: (input) =>
      saveBusinessClosedToday(input, {
        updateClosedOn: (id, closedOn) => updateActiveBusinessClosedOn(executeThroughDataApi, id, closedOn),
        now: () => new Date(),
      }),
    // One JSON line per editing request, for CloudWatch Logs Insights (design D-12).
    logRequest: (entry) => console.log(JSON.stringify(entry)),
  },
  catalog: {
    readPublicCatalog: (input) => readPublicCatalog(input, catalogRepository),
    readCatalogDraft: (input) => readCatalogDraft(input, catalogRepository),
    saveCatalogDraftItem: (input) => saveCatalogDraftItem(input, catalogRepository),
    publishCatalogDraft: (input) => publishCatalogDraft(input, catalogRepository),
    updateProductPhoto: (input) => updateProductPhoto(input, catalogRepository),
  },
});
