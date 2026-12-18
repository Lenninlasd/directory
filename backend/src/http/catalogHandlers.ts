import type { RequestHandler, Response } from 'express';
import type {
  PublishCatalogDraftOutcome,
  ReadCatalogDraftOutcome,
  ReadPublicCatalogOutcome,
  SaveCatalogDraftItemOutcome,
  UpdateProductPhotoOutcome,
} from '../services/catalogService.ts';
import { bodyField, sendEditingResponse } from './editingRequest.ts';

/**
 * Handlers of the business catalog routes (business-catalog spec; add-catalog-api design D-13). Each one only
 * passes the request's values to its service and maps the outcome to a response and, for the admin routes, a
 * log line.
 */

export type ReadPublicCatalog = (input: { id: string }) => Promise<ReadPublicCatalogOutcome>;
export type ReadCatalogDraft = (input: { id: string }) => Promise<ReadCatalogDraftOutcome>;
export type SaveCatalogDraftItem = (input: { id: string; position: string; body: unknown }) => Promise<SaveCatalogDraftItemOutcome>;
export type PublishCatalogDraft = (input: { id: string; revision: unknown }) => Promise<PublishCatalogDraftOutcome>;
export type UpdateProductPhoto = (input: { id: string; body: unknown }) => Promise<UpdateProductPhotoOutcome>;

/** `404` for an unknown business or a business with no open draft (spec, "Admin catalog routes"). */
function sendMissing(response: Response, status: 'not_found' | 'no_draft'): void {
  sendEditingResponse(response, 404, { error: status }, { outcome: 'not_found' });
}

/** `GET /businesses/{id}/catalog` (spec, "Public catalog"). No log line, like `GET /businesses`, except failures. */
export function publicCatalogHandler(readPublicCatalog: ReadPublicCatalog): RequestHandler<{ id: string }> {
  return async (request, response) => {
    const outcome = await readPublicCatalog({ id: request.params.id });
    if (outcome.status === 'not_found') {
      response.status(404).json({ error: 'not_found' });
      return;
    }
    response.json(outcome.catalog);
  };
}

/** `GET /businesses/{id}/catalog/draft` (spec, "Reading the draft"). */
export function readDraftHandler(readCatalogDraft: ReadCatalogDraft): RequestHandler<{ id: string }> {
  return async (request, response) => {
    const outcome = await readCatalogDraft({ id: request.params.id });
    if (outcome.status !== 'found') {
      sendMissing(response, outcome.status);
      return;
    }
    sendEditingResponse(response, 200, { draft: outcome.draft }, { outcome: 'read' });
  };
}

/** `PUT /businesses/{id}/catalog/draft/items/{position}` (spec, "Saving a draft product"). */
export function saveDraftItemHandler(saveCatalogDraftItem: SaveCatalogDraftItem): RequestHandler<{ id: string; position: string }> {
  return async (request, response) => {
    const outcome = await saveCatalogDraftItem({
      id: request.params.id,
      position: request.params.position,
      body: request.body as unknown,
    });
    if (outcome.status === 'invalid_item') {
      sendEditingResponse(response, 400, { error: 'invalid_item' }, { outcome: 'invalid' });
      return;
    }
    if (outcome.status !== 'saved') {
      sendMissing(response, outcome.status);
      return;
    }
    sendEditingResponse(response, 200, { draft: outcome.draft }, { outcome: 'saved' });
  };
}

/** `POST /businesses/{id}/catalog/draft/publish` (spec, "Publishing a catalog"). */
export function publishDraftHandler(publishCatalogDraft: PublishCatalogDraft): RequestHandler<{ id: string }> {
  return async (request, response) => {
    const outcome = await publishCatalogDraft({ id: request.params.id, revision: bodyField(request.body, 'revision') });
    switch (outcome.status) {
      case 'invalid_request':
        sendEditingResponse(response, 400, { error: 'invalid_request' }, { outcome: 'invalid' });
        return;
      case 'not_found':
      case 'no_draft':
        sendMissing(response, outcome.status);
        return;
      case 'draft_changed':
      case 'empty_draft':
        sendEditingResponse(response, 409, { error: outcome.status }, { outcome: 'conflict' });
        return;
      case 'doubtful_prices':
        sendEditingResponse(response, 409, { error: 'doubtful_prices', positions: outcome.positions }, { outcome: 'conflict' });
        return;
      case 'published':
        sendEditingResponse(response, 200, { catalog: outcome.catalog }, { outcome: 'published' });
        return;
    }
  };
}

/**
 * `PUT /businesses/{id}/catalog/photo` (spec, "Product photo update"). A success answers with the body of
 * `GET /businesses/{id}/catalog`, so the page can show the catalog as it now is.
 */
export function productPhotoHandler(updateProductPhoto: UpdateProductPhoto): RequestHandler<{ id: string }> {
  return async (request, response) => {
    const outcome = await updateProductPhoto({ id: request.params.id, body: request.body as unknown });
    switch (outcome.status) {
      case 'invalid_photo':
        sendEditingResponse(response, 400, { error: 'invalid_photo' }, { outcome: 'invalid' });
        return;
      case 'not_found':
        sendMissing(response, 'not_found');
        return;
      case 'promoted_catalog':
      case 'catalog_changed':
        sendEditingResponse(response, 409, { error: outcome.status }, { outcome: 'conflict' });
        return;
      case 'updated':
        sendEditingResponse(response, 200, outcome.catalog, { outcome: 'saved' });
        return;
    }
  };
}
