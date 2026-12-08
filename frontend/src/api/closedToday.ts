import { sendWithAdminKey } from './openingHours.ts';

/**
 * `PUT /businesses/{id}/closed-today` (business-editing spec, "Closed today update"; add-store-open-status design
 * D-9). `true` closes the business for today in the directory's time zone, `false` clears the mark. Returns the
 * stored `closedOn`. Throws `UnauthorizedError` on `401`, and a plain error with the status on any other failure.
 */
export async function saveClosedToday(input: {
  businessId: string;
  closedToday: boolean;
  adminKey: string;
}): Promise<string | null> {
  const url = `${import.meta.env.VITE_API_BASE_URL ?? ''}/businesses/${encodeURIComponent(input.businessId)}/closed-today`;
  const body = (await sendWithAdminKey(url, 'PUT', input.adminKey, { closedToday: input.closedToday })) as {
    closedOn: string | null;
  };
  return body.closedOn;
}
