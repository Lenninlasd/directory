import express, { type ErrorRequestHandler, type Express } from 'express';
import { requireAdminKey, type ReadAdminKey } from './auth/adminKey.ts';
import type { Business } from './domain/business.ts';
import {
  productPhotoHandler,
  publicCatalogHandler,
  publishDraftHandler,
  readDraftHandler,
  saveDraftItemHandler,
  type PublishCatalogDraft,
  type ReadCatalogDraft,
  type ReadPublicCatalog,
  type SaveCatalogDraftItem,
  type UpdateProductPhoto,
} from './http/catalogHandlers.ts';
import { saveClosedTodayHandler, type SaveBusinessClosedToday } from './http/closedTodayHandlers.ts';
import { logEditingRequest, readJsonBody, type LogEditingRequest } from './http/editingRequest.ts';
import {
  interpretOpeningHoursHandler,
  saveOpeningHoursHandler,
  type InterpretBusinessOpeningHours,
  type SaveBusinessOpeningHours,
} from './http/openingHoursHandlers.ts';

export interface EditingDependencies {
  readAdminKey: ReadAdminKey;
  interpretBusinessOpeningHours: InterpretBusinessOpeningHours;
  saveBusinessOpeningHours: SaveBusinessOpeningHours;
  saveBusinessClosedToday: SaveBusinessClosedToday;
  logRequest: LogEditingRequest;
}

/** The business catalog routes (business-catalog spec). The admin routes also use `editing`'s key and log. */
export interface CatalogRouteDependencies {
  readPublicCatalog: ReadPublicCatalog;
  readCatalogDraft: ReadCatalogDraft;
  saveCatalogDraftItem: SaveCatalogDraftItem;
  publishCatalogDraft: PublishCatalogDraft;
  updateProductPhoto: UpdateProductPhoto;
}

export interface AppDependencies {
  listBusinesses: () => Promise<Business[]>;
  /** Receives the failure for the logs. It never receives request data. */
  logError: (error: unknown) => void;
  /** The business-editing routes (business-editing spec). */
  editing: EditingDependencies;
  /**
   * The business catalog routes. The Lambda always passes them. Tests of the other routes leave them out, and
   * then the catalog routes are not mounted.
   */
  catalog?: CatalogRouteDependencies;
}

/**
 * Express app for the directory API. Each route only parses the request, calls a service, and responds.
 * An editing route runs, in this order: its log line, the admin key check, the JSON body, and its handler
 * (design D-7, D-12).
 */
export function createApp({ listBusinesses, logError, editing, catalog }: AppDependencies): Express {
  const app = express();
  const checkAdminKey = requireAdminKey(editing.readAdminKey);

  app.get('/businesses', async (_request, response) => {
    const businesses = await listBusinesses();
    response.json({ businesses });
  });

  app.post(
    '/businesses/:id/opening-hours/interpretation',
    logEditingRequest('POST /businesses/{id}/opening-hours/interpretation', editing.logRequest),
    checkAdminKey,
    readJsonBody('invalid_request'),
    interpretOpeningHoursHandler(editing.interpretBusinessOpeningHours, logError),
  );

  app.put(
    '/businesses/:id/opening-hours',
    logEditingRequest('PUT /businesses/{id}/opening-hours', editing.logRequest),
    checkAdminKey,
    readJsonBody('invalid_opening_hours'),
    saveOpeningHoursHandler(editing.saveBusinessOpeningHours),
  );

  app.put(
    '/businesses/:id/closed-today',
    logEditingRequest('PUT /businesses/{id}/closed-today', editing.logRequest),
    checkAdminKey,
    readJsonBody('invalid_closed_today'),
    saveClosedTodayHandler(editing.saveBusinessClosedToday),
  );

  if (catalog !== undefined) {
    // add-catalog-api design D-13: the public route needs no key and writes no log line except failures.
    app.get('/businesses/:id/catalog', publicCatalogHandler(catalog.readPublicCatalog));

    // The admin catalog routes run like the other editing routes. The GET has no body to read.
    app.get(
      '/businesses/:id/catalog/draft',
      logEditingRequest('GET /businesses/{id}/catalog/draft', editing.logRequest),
      checkAdminKey,
      readDraftHandler(catalog.readCatalogDraft),
    );

    app.put(
      '/businesses/:id/catalog/draft/items/:position',
      logEditingRequest('PUT /businesses/{id}/catalog/draft/items/{position}', editing.logRequest),
      checkAdminKey,
      readJsonBody('invalid_item'),
      saveDraftItemHandler(catalog.saveCatalogDraftItem),
    );

    app.post(
      '/businesses/:id/catalog/draft/publish',
      logEditingRequest('POST /businesses/{id}/catalog/draft/publish', editing.logRequest),
      checkAdminKey,
      readJsonBody('invalid_request'),
      publishDraftHandler(catalog.publishCatalogDraft),
    );

    // add-product-photos design D-23: gives a stored photo to published products. The bytes never reach the API.
    app.put(
      '/businesses/:id/catalog/photo',
      logEditingRequest('PUT /businesses/{id}/catalog/photo', editing.logRequest),
      checkAdminKey,
      readJsonBody('invalid_photo'),
      productPhotoHandler(catalog.updateProductPhoto),
    );
  }

  // Express 5 forwards errors from async handlers here. The body never includes error details (spec 001 AC-6.4).
  const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
    logError(error);
    response.status(500).json({ error: 'internal_error' });
  };
  app.use(handleError);

  return app;
}
