import { useRef, useState } from 'react';
import { savePhoto } from '../../../sandbox/uploadedPhotos.ts';
import { strings } from '../../strings.ts';
import { CameraIcon } from '../businesses/icons.tsx';
import { preparePhoto } from './preparePhoto.ts';

/** The upload of one product's photo, shared by its row and its dialog, so both show the same progress and error. */
export interface PhotoUpload {
  isUploading: boolean;
  /** The text to show, or `null`. */
  error: string | null;
  upload: (file: File) => Promise<void>;
  clearError: () => void;
}

/** `productIds` are the catalog products shown as one: every size gets the photo. */
export function usePhotoUpload(productIds: readonly string[]): PhotoUpload {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The browser crops and reduces the image before sending it, so any photo of a phone works.
  const upload = async (file: File) => {
    setError(null);
    setIsUploading(true);
    try {
      const prepared = await preparePhoto(file).catch(() => null);
      if (prepared === null) {
        setError(strings.unreadablePhoto);
        return;
      }
      await savePhoto(productIds, prepared);
    } catch {
      setError(strings.photoUploadError);
    } finally {
      setIsUploading(false);
    }
  };

  return { isUploading, error, upload, clearError: () => setError(null) };
}

interface PhotoPickerProps {
  productName: string;
  hasPhoto: boolean;
  /** Over the large photo of the dialog. */
  isLarge?: boolean;
  photoUpload: PhotoUpload;
}

// Admin mode: the button that chooses a photo, placed in a `relative` square. With no photo it fills the square;
// with one it is a camera in the corner, and the photo under it keeps its own click. It is the same element in both, so
// the focus stays on it when the first photo arrives.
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
            void upload(file);
          }
        }}
      />
    </>
  );
}
