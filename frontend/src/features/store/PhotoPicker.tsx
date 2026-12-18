import { useRef, useState } from 'react';
import { UnauthorizedError } from '../../api/openingHours.ts';
import { strings } from '../../strings.ts';
import { clearAdminKey, getAdminKey } from '../businesses/adminKey.ts';
import { CameraIcon } from '../businesses/icons.tsx';
import type { RequestAdminKey } from '../businesses/useAdminKeyRequest.ts';
import { preparePhoto } from './preparePhoto.ts';
import { useSaveProductPhoto } from './useProductPhotoMutation.ts';

/**
 * What admin mode gives the squares of a store page where the site accepts photos (business-editing spec, "Product
 * photo control"; add-product-photos design D-24), or `null` elsewhere.
 */
export interface PhotoEditing {
  businessId: string;
  /** Opens the key dialog held by the store page. */
  requestAdminKey: RequestAdminKey;
}

/** The upload of one product's photo, shared by its row and its dialog, so both show the same progress and error. */
export interface PhotoUpload {
  isUploading: boolean;
  /** The error text to show, or `null`. */
  error: string | null;
  /** "Foto guardada" once a photo was saved, for a status message that is always rendered; otherwise `''`. */
  savedMessage: string;
  upload: (file: File) => void;
  clearError: () => void;
}

/**
 * One per product in admin mode (add-product-photos design D-27). `productIds` are the catalog products shown as one:
 * every size gets the photo. The browser prepares the image, then the key kept for the tab, or the one the admin
 * enters, sends it. A wrong key is forgotten and asked for again, and the same prepared photo is sent with the new one.
 */
export function usePhotoUpload(productIds: readonly string[], { businessId, requestAdminKey }: PhotoEditing): PhotoUpload {
  const saving = useSaveProductPhoto(businessId);
  const [isPreparing, setIsPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const isUploading = isPreparing || saving.isPending;

  const send = (photo: Blob, adminKey: string) => {
    saving.mutate(
      { photo, productIds, adminKey },
      {
        onSuccess: () => setIsSaved(true),
        onError: (failure) => {
          if (failure instanceof UnauthorizedError) {
            // business-editing spec, "A wrong key".
            clearAdminKey();
            requestAdminKey({ rejected: true, onKey: (newKey) => send(photo, newKey) });
          } else {
            // Also for `catalog_changed`, whose catalog the mutation loads again (scenario "The catalog was published
            // again").
            setError(strings.photoUploadError);
          }
        },
      },
    );
  };

  const upload = async (file: File) => {
    if (isUploading) {
      return;
    }
    setError(null);
    setIsSaved(false);
    setIsPreparing(true);
    const photo = await preparePhoto(file).catch(() => null);
    setIsPreparing(false);
    if (photo === null) {
      setError(strings.unreadablePhoto);
      return;
    }
    const adminKey = getAdminKey();
    if (adminKey === null) {
      // business-editing spec, "No key yet".
      requestAdminKey({ rejected: false, onKey: (newKey) => send(photo, newKey) });
      return;
    }
    send(photo, adminKey);
  };

  return {
    isUploading,
    error,
    savedMessage: isSaved ? strings.photoSaved : '',
    upload: (file) => void upload(file),
    clearError: () => setError(null),
  };
}

interface PhotoPickerProps {
  productName: string;
  hasPhoto: boolean;
  /** Over the large photo of the product dialog. */
  isLarge?: boolean;
  photoUpload: PhotoUpload;
}

// business-editing spec, "Product photo control"; add-product-photos design D-27, D-28. The button that chooses a
// photo, placed in a `relative` square. With no photo it fills the square; with one it is a camera in the corner, and
// the photo under it keeps its own click. It is the same element in both, so the focus stays on it when the first
// photo arrives.
export function PhotoPicker({ productName, hasPhoto, isLarge = false, photoUpload }: PhotoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { isUploading, upload } = photoUpload;

  return (
    <>
      {isUploading && (
        <span
          className={`pointer-events-none absolute inset-0 z-1 grid place-items-center rounded-[inherit] text-xs font-medium text-cream ${
            hasPhoto ? 'bg-espresso/70' : 'bg-espresso'
          }`}
        >
          {strings.uploadingPhoto}
        </span>
      )}
      <button
        type="button"
        // Not `disabled`, which would drop the keyboard focus while the photo uploads.
        aria-disabled={isUploading}
        onClick={() => {
          if (!isUploading) {
            inputRef.current?.click();
          }
        }}
        aria-label={hasPhoto ? strings.changePhotoLabel(productName) : strings.addPhotoLabel(productName)}
        // The press shows at once and comes back slowly: the window to choose a file takes a moment to open, so even a
        // quick tap must be seen. Phones have no hover, so this is their only sign.
        className={`group absolute grid place-items-center transition duration-300 focus-visible:outline-2 focus-visible:outline-espresso active:duration-0 motion-safe:active:scale-92 ${
          hasPhoto
            ? `size-11 rounded-full focus-visible:-outline-offset-2 ${isLarge ? 'right-4 bottom-4' : 'right-0 bottom-0'}`
            : 'inset-0 rounded-[inherit] border border-dashed border-roast/60 text-roast hover:border-roast hover:bg-espresso/4 focus-visible:outline-offset-2 active:border-roast active:bg-espresso/10'
        } ${isUploading ? 'cursor-progress' : 'cursor-pointer'}`}
      >
        {hasPhoto ? (
          // Smaller than its button, whose 44 px are for the finger.
          <span
            className={`grid ${isLarge ? 'size-11' : 'size-8'} place-items-center rounded-full bg-paper/95 text-espresso shadow-md transition-transform duration-300 motion-safe:group-hover:scale-110`}
          >
            <CameraIcon className={isLarge ? 'size-5' : 'size-4.5'} />
          </span>
        ) : (
          <span className="flex flex-col items-center gap-1 text-xs">
            <CameraIcon className="size-6" />
            {strings.addPhoto}
          </span>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Choosing the same file again must fire `change` again.
          event.target.value = '';
          if (file !== undefined) {
            upload(file);
          }
        }}
      />
    </>
  );
}
