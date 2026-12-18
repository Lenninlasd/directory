import { useEffect, useRef, useState } from 'react';
import type { Business } from '../../api/businesses.ts';
import { strings } from '../../strings.ts';
import { getAdminKey, setAdminKey } from './adminKey.ts';
import type { RequestAdminKey } from './useAdminKeyRequest.ts';

/**
 * The state of editing hours in a dialog that shows `business`, for its "Editar con IA" button, its `AdminKeyDialog`,
 * and its `OpeningHoursEditor` (business-editing spec, "Admin mode" and "Opening hours edit flow"). The detail dialog
 * and the store page's information dialog share it, and each keeps its own markup (edit-hours-on-store-page design
 * D-4). With `requestAdminKey`, the key is asked for through the dialog of the page that gives it, as the store page
 * does (add-product-photos design D-27); without it, through `keyDialogProps`.
 */
export function useOpeningHoursEditing(business: Business | null, requestAdminKey: RequestAdminKey | null = null) {
  // Kept by business id, so it never carries over to another business (business-editing design D-14).
  const [editingBusinessId, setEditingBusinessId] = useState<string | null>(null);
  const [savedBusinessId, setSavedBusinessId] = useState<string | null>(null);
  // The business whose "Editar con IA" is waiting for the admin key (business-editing design D-19).
  const [keyRequestBusinessId, setKeyRequestBusinessId] = useState<string | null>(null);
  const businessId = business?.id ?? null;
  const isEditing = businessId !== null && editingBusinessId === businessId;

  // When the panel closes, focus goes back to "Editar con IA", since the focused control was removed.
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusToEditButtonRef = useRef(false);
  useEffect(() => {
    if (!isEditing && returnFocusToEditButtonRef.current) {
      returnFocusToEditButtonRef.current = false;
      editButtonRef.current?.focus();
    }
  }, [isEditing]);

  const openEditor = () => {
    setSavedBusinessId(null);
    setEditingBusinessId(businessId);
  };
  const closeEditor = (savedBusinessIdOrNull: string | null) => {
    returnFocusToEditButtonRef.current = true;
    setEditingBusinessId(null);
    setSavedBusinessId(savedBusinessIdOrNull);
  };

  return {
    isEditing,
    editButtonRef,
    /** For "Editar con IA". The key is asked for once per tab, in its own dialog, before the panel opens. */
    startEditing: () => {
      if (getAdminKey() !== null) {
        openEditor();
      } else if (requestAdminKey !== null) {
        requestAdminKey({ rejected: false, onKey: openEditor });
      } else {
        setKeyRequestBusinessId(businessId);
      }
    },
    keyDialogProps: {
      open: businessId !== null && keyRequestBusinessId === businessId,
      rejected: false,
      onSubmit: (adminKey: string) => {
        setAdminKey(adminKey);
        setKeyRequestBusinessId(null);
        openEditor();
      },
      onClose: () => setKeyRequestBusinessId(null),
    },
    editorProps: {
      onCancel: () => closeEditor(null),
      onSaved: () => closeEditor(businessId),
    },
    /** "Horario actualizado" after a save, for a live region that is always rendered, and otherwise empty. */
    savedMessage: businessId !== null && savedBusinessId === businessId ? strings.saved : '',
    /** For when the dialog closes: it closes the panel and stores nothing (business-editing spec, "Canceling"). */
    reset: () => {
      setEditingBusinessId(null);
      setSavedBusinessId(null);
      setKeyRequestBusinessId(null);
    },
  };
}
