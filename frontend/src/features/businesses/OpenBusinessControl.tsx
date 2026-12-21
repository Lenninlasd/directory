import { Link } from '@tanstack/react-router';
import type { Business } from '../../api/businesses.ts';
import { fromDirectoryState, isPlainClick, STORE_ROUTE_PATH } from '../../navigation.ts';
import { strings } from '../../strings.ts';
import { adminSearch } from './adminMode.ts';
import { opensStorePage } from './directory.ts';

interface OpenBusinessControlProps {
  business: Pick<Business, 'id' | 'name' | 'hasCatalog' | 'storeName'>;
  /** The link to the store page keeps admin mode (directory spec, "Store page address"). */
  adminMode: boolean;
  /**
   * Called with the control that was activated: the "Ver detalles" button, so focus can return to it when the dialog
   * closes (plan D-5), or the link to the store page, before the router follows it, so the way back can focus it
   * (add-store-page design D-5).
   */
  onOpen: (trigger: HTMLElement) => void;
}

const className =
  'absolute inset-0 z-10 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink';

/**
 * The control that covers a tile, whose box must be `relative`: a router link to the store page
 * for a business with a catalog, and otherwise the button that opens the dialog (add-store-page design D-6). The link
 * goes to the store address: the one with the store name when the business has one, and the one with its id otherwise.
 * Both open the same page, and neither is replaced by the other (add-store-slugs design D-6).
 */
export function OpenBusinessControl({ business, adminMode, onOpen }: OpenBusinessControlProps) {
  return opensStorePage(business) ? (
    // A real link: a plain click navigates in the app, and a click with Ctrl or Cmd opens a new tab.
    <Link
      to={STORE_ROUTE_PATH}
      params={{ businessId: business.storeName ?? business.id }}
      search={adminSearch(adminMode)}
      state={fromDirectoryState()}
      onClick={(event) => {
        if (isPlainClick(event)) {
          onOpen(event.currentTarget);
        }
      }}
      aria-label={strings.viewCatalogLabel(business.name)}
      className={className}
    />
  ) : (
    <button
      type="button"
      onClick={(event) => onOpen(event.currentTarget)}
      aria-label={strings.viewDetailsLabel(business.name)}
      className={className}
    />
  );
}
