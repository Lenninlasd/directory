import { useState } from 'react';
import { setAdminKey } from './adminKey.ts';

/** A request for the admin key: what to do once the admin enters it. */
export interface AdminKeyRequest {
  /** After a `401`: the dialog shows "Clave incorrecta" (business-editing spec, "Wrong key"). */
  rejected: boolean;
  /** Called with the key the admin entered, already kept for the tab. */
  onKey: (adminKey: string) => void;
}

export type RequestAdminKey = (request: AdminKeyRequest) => void;

/**
 * One key dialog for a page where several controls need the admin key: the store page's information dialog and its
 * photo control (business-editing spec, "Admin mode"; add-product-photos design D-27). The page renders
 * `AdminKeyDialog` with `keyDialogProps`, and a control calls `requestAdminKey` with what to do once a key is entered.
 * Closing the dialog without a key drops the request, so nothing is sent (scenario "Closing the key dialog").
 */
export function useAdminKeyRequest() {
  const [request, setRequest] = useState<AdminKeyRequest | null>(null);
  const requestAdminKey: RequestAdminKey = setRequest;

  return {
    requestAdminKey,
    keyDialogProps: {
      open: request !== null,
      rejected: request?.rejected ?? false,
      onSubmit: (adminKey: string) => {
        // Kept for the tab. If the storage is blocked, the key is still used for this request.
        setAdminKey(adminKey);
        setRequest(null);
        request?.onKey(adminKey);
      },
      onClose: () => setRequest(null),
    },
  };
}
