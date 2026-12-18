import { useRef, useState } from 'react';
import type { CatalogCurrency } from '../../api/catalog.ts';
import { strings } from '../../strings.ts';
import type { CatalogItem } from './catalogView.ts';
import { photoUrl } from './photo.ts';
import { PhotoPicker, usePhotoUpload, type PhotoEditing, type PhotoUpload } from './PhotoPicker.tsx';
import { ProductDialog } from './ProductDialog.tsx';
import { Control, Price, type Ordering } from './ProductRowParts.tsx';

interface ProductItemProps {
  item: CatalogItem;
  currency: CatalogCurrency;
  /** `null` for a business without a valid WhatsApp number, whose rows have no control (scenario "No WhatsApp number"). */
  ordering: Ordering | null;
  /**
   * Whether the products have their square: the catalog has a photo, or admin mode can add one (add-product-photos
   * design D-15).
   */
  showsPhotos: boolean;
  /** In admin mode where the site accepts photos, what the square needs to change the photo; otherwise `null`. */
  photoEditing: PhotoEditing | null;
}

interface PhotoProps {
  item: CatalogItem;
  currency: CatalogCurrency;
  ordering: Ordering | null;
  /** The upload of the product's photo in admin mode, or `null` for a visitor, who cannot change it. */
  photoUpload: PhotoUpload | null;
}

const photoFrameClassName = 'size-20 shrink-0 rounded-2xl bg-espresso/6 sm:size-28';

/**
 * The square at the left of a product (directory spec, "Store page product photos"). A photo is the button that opens
 * the product dialog. A product without a photo keeps the square, with its initial, so every name starts on the same
 * line; it opens nothing, since the row already shows all there is. A photo that fails to load becomes the initial too
 * (add-product-photos design D-19): the failure is kept by the photo's name, so a new photo is tried again. In admin
 * mode the square also has the button that adds or changes the photo (add-product-photos design D-27), and the row,
 * which wraps, gives an error a whole line.
 */
function Photo({ item, currency, ordering, photoUpload }: PhotoProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const photo = item.photo !== null && item.photo !== failedPhoto ? item.photo : null;

  if (photo === null && photoUpload === null) {
    return (
      <span aria-hidden="true" className={`grid place-items-center font-display text-3xl text-roast/60 ${photoFrameClassName}`}>
        {Array.from(item.name)[0]}
      </span>
    );
  }

  // Safari does not focus a button on click, so focus goes back to the photo explicitly, as in the other dialogs.
  const close = () => {
    setIsOpen(false);
    photoUpload?.clearError();
    buttonRef.current?.focus();
  };

  return (
    <>
      <div className={`relative ${photoFrameClassName}`}>
        {photo !== null && (
          // The press shows at once and comes back slowly, so even a quick tap is seen (add-product-photos design D-28).
          <button
            ref={buttonRef}
            type="button"
            onClick={() => {
              photoUpload?.clearError();
              setIsOpen(true);
            }}
            aria-haspopup="dialog"
            aria-label={strings.viewPhotoLabel(item.name)}
            className="group block size-full cursor-zoom-in overflow-hidden rounded-[inherit] transition duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso active:brightness-95 active:duration-0 motion-safe:active:scale-92"
          >
            {/* Its size is fixed by the square, so the page does not move when it arrives. */}
            <img
              src={photoUrl(photo)}
              alt=""
              width={112}
              height={112}
              loading="lazy"
              decoding="async"
              onError={() => setFailedPhoto(photo)}
              className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
            />
          </button>
        )}
        {photoUpload !== null && <PhotoPicker productName={item.name} hasPhoto={photo !== null} photoUpload={photoUpload} />}
      </div>
      {photoUpload !== null && (
        <>
          {/* While the dialog is open the error is in it: the page behind a modal dialog is not read. */}
          {photoUpload.error !== null && !isOpen && (
            <p role="alert" className="order-last basis-full text-sm text-terracotta">
              {photoUpload.error}
            </p>
          )}
          {/* Always rendered, so screen readers announce it. */}
          <p role="status" className="sr-only">
            {photoUpload.savedMessage}
          </p>
        </>
      )}
      {isOpen && photo !== null && (
        <ProductDialog
          item={item}
          photo={photo}
          currency={currency}
          ordering={ordering}
          photoUpload={photoUpload}
          onClose={close}
        />
      )}
    </>
  );
}

/** The square in admin mode: only there is the upload's mutation created, so visitors observe none. */
function AdminPhoto({ photoEditing, ...props }: Omit<PhotoProps, 'photoUpload'> & { photoEditing: PhotoEditing }) {
  const photoUpload = usePhotoUpload(
    props.item.rows.map((row) => row.product.id),
    photoEditing,
  );
  return <Photo {...props} photoUpload={photoUpload} />;
}

function Square({ photoEditing, ...props }: Omit<PhotoProps, 'photoUpload'> & { photoEditing: PhotoEditing | null }) {
  return photoEditing === null ? <Photo {...props} photoUpload={null} /> : <AdminPhoto {...props} photoEditing={photoEditing} />;
}

// One product of the catalog (directory spec, "Store page catalog"; design D-8). A product alone shows its variant
// next to its name; the sizes of a product share its name and show a row each, with a quantity control each. Labels
// and descriptions come from the catalog view. In a catalog with photos every product has its square at the left,
// with the layout of the playground (add-product-photos design D-15); otherwise the markup is the one without photos.
export function ProductItem({ item, currency, ordering, showsPhotos, photoEditing }: ProductItemProps) {
  const [first] = item.rows;
  if (first === undefined) {
    return null;
  }

  if (item.rows.length === 1) {
    if (showsPhotos) {
      return (
        // On phones the control shares the line of the price, so the photo does not squeeze the name. From `sm` it is
        // at the right of the name, as without photos (scenario "A phone").
        <li className="flex flex-wrap items-start gap-4 py-6 sm:gap-5">
          <Square item={item} currency={currency} ordering={ordering} photoEditing={photoEditing} />
          <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-3 sm:gap-x-5">
            <div className="col-span-2 sm:col-span-1">
              <p className="font-display text-xl leading-snug break-words">
                {item.name}
                {first.label !== null && <span className="font-text text-sm text-roast"> · {first.label}</span>}
              </p>
              {item.description !== null && (
                <p className="mt-1.5 max-w-prose text-sm leading-relaxed break-words text-roast">{item.description}</p>
              )}
            </div>
            <p className="mt-3 self-center text-[0.95rem] sm:col-start-1 sm:mt-2.5 sm:self-start">
              <Price product={first.product} currency={currency} />
            </p>
            <div className="mt-3 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:mt-0">
              <Control product={first.product} ordering={ordering} />
            </div>
          </div>
        </li>
      );
    }
    return (
      <li className="flex items-start gap-5 py-6">
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl leading-snug break-words">
            {item.name}
            {first.label !== null && <span className="font-text text-sm text-roast"> · {first.label}</span>}
          </p>
          {item.description !== null && (
            <p className="mt-1.5 max-w-prose text-sm leading-relaxed break-words text-roast">{item.description}</p>
          )}
          <p className="mt-2.5 text-[0.95rem]">
            <Price product={first.product} currency={currency} />
          </p>
        </div>
        <Control product={first.product} ordering={ordering} />
      </li>
    );
  }

  const sizes = (
    <>
      <p className="font-display text-xl leading-snug break-words">{item.name}</p>
      {item.description !== null && (
        <p className="mt-1.5 max-w-prose text-sm leading-relaxed break-words text-roast">{item.description}</p>
      )}
      <ul className="mt-3 space-y-2">
        {item.rows.map((row) => (
          <li key={row.product.id} className="flex items-center gap-4">
            <div className="min-w-0 flex-1 text-sm break-words">
              <p>
                <span>{row.label ?? item.name}</span>{' '}
                {/* Real spaces around it, so a screen reader does not join the label and the price. Roast, not
                    hairline: the hairline color draws only rules, never text (design D-12). */}
                <span className="text-roast" aria-hidden="true">
                  —
                </span>{' '}
                <Price product={row.product} currency={currency} />
              </p>
              {row.description !== null && <p className="mt-0.5 text-roast">{row.description}</p>}
            </div>
            <Control product={row.product} ordering={ordering} />
          </li>
        ))}
      </ul>
    </>
  );

  if (!showsPhotos) {
    return <li className="py-6">{sizes}</li>;
  }
  // The sizes share one square, with the first photo among them (scenario "Sizes of a product").
  return (
    <li className="flex flex-wrap items-start gap-4 py-6 sm:gap-5">
      <Square item={item} currency={currency} ordering={ordering} photoEditing={photoEditing} />
      <div className="min-w-0 flex-1">{sizes}</div>
    </li>
  );
}
