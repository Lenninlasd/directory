import type { RequestHandler } from 'express';
import type { SaveBusinessClosedTodayOutcome } from '../services/closedTodayService.ts';
import { bodyObject, sendEditingResponse } from './editingRequest.ts';

export type SaveBusinessClosedToday = (input: {
  id: string;
  body: Record<string, unknown> | undefined;
}) => Promise<SaveBusinessClosedTodayOutcome>;

/**
 * Handler of `PUT /businesses/{id}/closed-today` (business-editing spec, "Closed today update"). It passes the whole
 * body, since the service rejects any field besides `closedToday`, and maps the outcome to a response and a log line.
 */
export function saveClosedTodayHandler(saveBusinessClosedToday: SaveBusinessClosedToday): RequestHandler<{ id: string }> {
  return async (request, response) => {
    const outcome = await saveBusinessClosedToday({ id: request.params.id, body: bodyObject(request.body) });

    if (outcome.status === 'not_found') {
      sendEditingResponse(response, 404, { error: 'not_found' }, { outcome: 'not_found' });
      return;
    }
    if (outcome.status === 'invalid_closed_today') {
      sendEditingResponse(response, 400, { error: 'invalid_closed_today' }, { outcome: 'invalid' });
      return;
    }
    sendEditingResponse(response, 200, { closedOn: outcome.closedOn }, { outcome: 'saved' });
  };
}
