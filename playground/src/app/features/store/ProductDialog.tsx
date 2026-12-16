import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import type { CatalogCurrency } from '../../api/catalog.ts';
import { strings } from '../../strings.ts';
import { CloseIcon } from '../businesses/icons.tsx';
import type { CatalogItem } from './catalogView.ts';
import { PhotoPicker, type PhotoUpload } from './PhotoPicker.tsx';
import { Control, Price, type Ordering } from './ProductItem.tsx';

interface ProductDialogProps {
  item: CatalogItem;
  photo: string;
  currency: CatalogCurrency;
  /** `null` for a business without a valid WhatsApp number, whose products cannot be ordered. */
  ordering: Ordering | null;
  /** The upload of the product's photo in admin mode, or `null` for a visitor, who cannot change it. */
  photoUpload: PhotoUpload | null;
  /** Called once the dialog has closed, by any means. */
  onClose: () => void;
}

// A product with its photo in large, its whole text, and the same quantity controls as its row. A native modal dialog,
// like the information dialog: a sheet on phones with the photo on top, and centered from `sm` with the photo at the
// left. Rendered only while it is open, so the catalog does not hold a dialog per product.
export function ProductDialog({ item, photo, currency, ordering, photoUpload, onClose }: ProductDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog !== null && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  // The page behind it does not scroll, with the class of the other dialogs.
  useEffect(() => {
    document.documentElement.classList.add('overflow-hidden');
    return () => document.documentElement.classList.remove('overflow-hidden');
  }, []);

  const close = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      // The dialog element itself is only hit outside its content, on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      className="mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-lg overflow-hidden rounded-t-3xl bg-paper p-0 font-text text-espresso shadow-2xl backdrop:bg-espresso/40 sm:m-auto sm:max-w-3xl sm:rounded-3xl motion-safe:animate-rise"
    >
      <div className="relative flex max-h-[92dvh] flex-col sm:grid sm:grid-cols-2">
        {/* First in the DOM, so showModal() focuses "Cerrar". Over the photo on phones, so it has a background. */}
        <button
          type="button"
          onClick={close}
          aria-label={strings.closeDialogLabel}
          className="absolute top-4 right-4 z-10 grid size-11 place-items-center rounded-full bg-paper/90 shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso sm:bg-transparent sm:shadow-none sm:hover:bg-espresso/5"
        >
          <CloseIcon className="size-5" />
        </button>
        <div className="relative aspect-square max-h-[45dvh] w-full shrink-0 bg-espresso/6 sm:h-full sm:max-h-[92dvh] sm:min-h-0">
          <img src={photo} alt={strings.photoAlt(item.name)} className="absolute inset-0 size-full object-cover" />
          {photoUpload !== null && <PhotoPicker productName={item.name} hasPhoto isLarge photoUpload={photoUpload} />}
        </div>
        <div className="flex min-h-0 flex-col overflow-y-auto px-6 py-6 sm:px-8 sm:pt-16 sm:pb-8">
          <h2 id={titleId} className="font-display text-3xl leading-tight font-normal tracking-tight break-words">
            {item.name}
          </h2>
          {item.description !== null && (
            <p className="mt-3 text-sm leading-relaxed break-words text-roast">{item.description}</p>
          )}
          {photoUpload !== null && photoUpload.error !== null && (
            <p role="alert" className="mt-3 mb-5 text-sm text-terracotta">
              {photoUpload.error}
            </p>
          )}
          <ul className="mt-5 divide-y divide-hairline border-t border-hairline sm:mt-auto">
            {item.rows.map((row) => (
              <li key={row.product.id} className="flex min-h-18 items-center gap-4 py-3">
                <div className="min-w-0 flex-1 break-words">
                  {row.label !== null && <p className="text-sm text-roast">{row.label}</p>}
                  <p className="text-lg">
                    <Price product={row.product} currency={currency} />
                  </p>
                  {row.description !== null && <p className="mt-0.5 text-sm text-roast">{row.description}</p>}
                </div>
                <Control product={row.product} ordering={ordering} showsAddText />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </dialog>
  );
}
