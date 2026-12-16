import { useRef, useState, type ChangeEvent } from 'react';
import { savePhoto } from '../../../sandbox/uploadedPhotos.ts';
import { strings } from '../../strings.ts';
import { CameraIcon } from '../businesses/icons.tsx';
import { preparePhoto } from './preparePhoto.ts';

interface PhotoPickerProps {
  productName: string;
  /** The catalog products shown as this one: every size gets the photo. */
  productIds: readonly string[];
  /** The photo it has now, or `null`. */
  photo: string | null;
  frameClassName: string;
}

// The square sinks and darkens at once when pressed, and comes back slowly: the window to choose a file takes a moment
// to open, so even a quick tap must be seen. Phones have no hover, so this is their only sign.
const pressClassName =
  'cursor-pointer active:brightness-95 active:duration-0 motion-safe:active:scale-92';
const emptyHoverClassName =
  'hover:border-roast hover:bg-espresso/9 active:border-roast active:bg-espresso/12';

type PickerState = 'idle' | 'uploading' | 'unreadable' | 'failed';

// The square of a product in admin mode: it picks a photo, or replaces the one it has. The browser crops and reduces
// the image before sending it, so any photo of a phone works. It goes in a wrapping row: an error takes a whole line.
export function PhotoPicker({ productName, productIds, photo, frameClassName }: PhotoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<PickerState>('idle');
  const isUploading = state === 'uploading';

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (file === undefined) {
      return;
    }
    setState('uploading');
    let prepared: Blob;
    try {
      prepared = await preparePhoto(file);
    } catch {
      setState('unreadable');
      return;
    } finally {
      // Choosing the same file again must fire `change` again.
      input.value = '';
    }
    try {
      await savePhoto(productIds, prepared);
      setState('idle');
    } catch {
      setState('failed');
    }
  };

  return (
    <>
      <button
        type="button"
        // Not `disabled`, which would drop the keyboard focus while the photo uploads.
        aria-disabled={isUploading}
        onClick={() => {
          if (!isUploading) {
            inputRef.current?.click();
          }
        }}
        aria-label={photo === null ? strings.addPhotoLabel(productName) : strings.changePhotoLabel(productName)}
        className={`group relative overflow-hidden transition duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso ${frameClassName} ${
          photo === null ? 'border border-dashed border-roast/60 text-roast' : ''
        } ${isUploading ? 'cursor-progress' : `${pressClassName} ${photo === null ? emptyHoverClassName : ''}`}`}
      >
        {photo === null ? (
          <span className="flex h-full flex-col items-center justify-center gap-1 text-xs">
            <CameraIcon className="size-6" />
            {strings.addPhoto}
          </span>
        ) : (
          <>
            <img src={photo} alt="" width={112} height={112} loading="lazy" decoding="async" className="size-full object-cover" />
            <span className="absolute right-1.5 bottom-1.5 grid size-8 place-items-center rounded-full bg-paper/95 text-espresso shadow-md transition-transform duration-300 motion-safe:group-hover:scale-110">
              <CameraIcon className="size-4.5" />
            </span>
          </>
        )}
        {isUploading && (
          <span
            className={`absolute inset-0 grid place-items-center text-xs font-medium text-cream ${
              photo === null ? 'bg-espresso' : 'bg-espresso/70'
            }`}
          >
            {strings.uploadingPhoto}
          </span>
        )}
      </button>
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={(event) => void upload(event)} />
      {(state === 'unreadable' || state === 'failed') && (
        <p role="alert" className="order-last basis-full text-sm text-terracotta">
          {state === 'unreadable' ? strings.unreadablePhoto : strings.photoUploadError}
        </p>
      )}
    </>
  );
}
