import { useRef, useState } from 'react';
import type { CatalogCurrency, CatalogProduct } from '../../api/catalog.ts';
import { productPhoto } from '../../../sandbox/productPhotos.ts';
import { useShowsPhotos } from '../../../sandbox/photosSetting.ts';
import { useUploadedPhoto } from '../../../sandbox/uploadedPhotos.ts';
import { strings } from '../../strings.ts';
import { useAdminMode } from '../businesses/adminMode.ts';
import type { CatalogItem } from './catalogView.ts';
import { productTitle, type Order } from './order.ts';
import { PhotoPicker, usePhotoUpload } from './PhotoPicker.tsx';
import { priceText } from './price.ts';
import { ProductDialog } from './ProductDialog.tsx';
import { QuantityControl } from './QuantityControl.tsx';

/** The order and its changes, for the quantity controls of the rows. */
export interface Ordering {
  order: Order;
  onAdd: (productId: string) => void;
  onRemove: (productId: string) => void;
  /** `false` while the store is closed: no "+" adds (directory spec, "Store page while closed"). */
  canAdd: boolean;
}

interface ProductItemProps {
  item: CatalogItem;
  currency: CatalogCurrency;
  /** `null` for a business without a valid WhatsApp number, whose rows have no control (scenario "No WhatsApp number"). */
  ordering: Ordering | null;
}

interface ControlProps {
  product: CatalogProduct;
  ordering: Ordering | null;
  showsAddText?: boolean;
}

export function Control({ product, ordering, showsAddText = false }: ControlProps) {
  if (ordering === null) {
    return null;
  }
  return (
    <QuantityControl
      productTitle={productTitle(product)}
      units={ordering.order[product.id] ?? 0}
      onAdd={() => ordering.onAdd(product.id)}
      onRemove={() => ordering.onRemove(product.id)}
      canAdd={ordering.canAdd}
      showsAddText={showsAddText}
    />
  );
}

/** The price, the price note, or "Precio a consultar" (directory spec, "Store page prices"; design D-9). */
export function Price({ product, currency }: { product: CatalogProduct; currency: CatalogCurrency }) {
  return (
    <span className={`tabular-nums ${product.price === null ? 'text-roast' : 'font-semibold'}`}>
      {priceText(product, currency)}
    </span>
  );
}

/**
 * The photo at the left of a product, which opens its dialog. A product without one keeps the square, with its
 * initial, so every name starts on the same line; it opens nothing, since the row already shows all there is.
 * In admin mode the square also has the button that adds or changes the photo. It goes in a wrapping row, where an
 * error takes a whole line.
 */
function Photo({ item, currency, ordering }: ProductItemProps) {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const adminMode = useAdminMode();
  const photoUpload = usePhotoUpload(item.rows.map((row) => row.product.id));
  const uploaded = useUploadedPhoto(item.rows[0]?.product.id);
  const showsStockPhotos = useShowsPhotos();
  const source = uploaded ?? (showsStockPhotos ? productPhoto(item.name) : null);
  const frame = 'size-20 shrink-0 rounded-2xl bg-espresso/6 sm:size-28';

  if (source === null && !adminMode) {
    return (
      <span aria-hidden="true" className={`grid place-items-center font-display text-3xl text-roast/60 ${frame}`}>
        {item.name.charAt(0)}
      </span>
    );
  }

  // Safari does not focus a button on click, so focus goes back to the photo explicitly, as in the other dialogs.
  const close = () => {
    setIsOpen(false);
    photoUpload.clearError();
    buttonRef.current?.focus();
  };

  return (
    <>
      <div className={`relative ${frame}`}>
        {source !== null && (
          <button
            ref={buttonRef}
            type="button"
            onClick={() => {
              photoUpload.clearError();
              setIsOpen(true);
            }}
            aria-haspopup="dialog"
            aria-label={strings.viewPhotoLabel(item.name)}
            className="group block size-full cursor-zoom-in overflow-hidden rounded-[inherit] transition duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso active:brightness-95 active:duration-0 motion-safe:active:scale-92"
          >
            <img
              src={source}
              alt=""
              width={112}
              height={112}
              loading="lazy"
              decoding="async"
              className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
            />
          </button>
        )}
        {adminMode && <PhotoPicker productName={item.name} hasPhoto={source !== null} photoUpload={photoUpload} />}
      </div>
      {/* While the dialog is open the error is in it: the page behind a modal dialog is not read. */}
      {photoUpload.error !== null && !isOpen && (
        <p role="alert" className="order-last basis-full text-sm text-terracotta">
          {photoUpload.error}
        </p>
      )}
      {isOpen && source !== null && (
        <ProductDialog
          item={item}
          photo={source}
          currency={currency}
          ordering={ordering}
          photoUpload={adminMode ? photoUpload : null}
          onClose={close}
        />
      )}
    </>
  );
}

// One product of the catalog (directory spec, "Store page catalog"; design D-8). A product alone shows its variant
// next to its name; the sizes of a product share its name and show a row each, with a quantity control each. Labels
// and descriptions come from the catalog view.
export function ProductItem({ item, currency, ordering }: ProductItemProps) {
  const showsStockPhotos = useShowsPhotos();
  // Admin mode always has the squares: that is where the first photo of a catalog is added.
  const showsPhotos = useAdminMode() || showsStockPhotos;
  const [first] = item.rows;
  if (first === undefined) {
    return null;
  }

  if (item.rows.length === 1) {
    if (showsPhotos) {
      return (
        // On phones the control shares the line of the price, so the photo does not squeeze the name. From `sm` it is
        // at the right of the name, as without photos.
        <li className="flex flex-wrap items-start gap-4 py-6 sm:gap-5">
          <Photo item={item} currency={currency} ordering={ordering} />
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

  return (
    <li className={showsPhotos ? 'flex flex-wrap items-start gap-4 py-6 sm:gap-5' : 'py-6'}>
      {showsPhotos && <Photo item={item} currency={currency} ordering={ordering} />}
      <div className="min-w-0 flex-1">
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
      </div>
    </li>
  );
}
