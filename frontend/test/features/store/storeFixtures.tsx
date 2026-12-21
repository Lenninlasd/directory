import { QueryClientProvider } from '@tanstack/react-query';
import type { Business } from '../../../src/api/businesses.ts';
import type { Catalog, CatalogProduct } from '../../../src/api/catalog.ts';
import { StorePage } from '../../../src/features/store/StorePage.tsx';
import { fromDirectoryState } from '../../../src/navigation.ts';
import { createQueryClient } from '../../../src/queryClient.ts';
import { renderWithRouter } from '../../renderWithRouter.tsx';

// Shared data of the store page tests. Each test file mocks `fetchBusinesses` and `fetchCatalog` itself,
// since `vi.mock` applies to the file that calls it.

export const BUSINESS_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';

/**
 * Saturday 2026-12-05 at 10:00 in Colombia, given in UTC so it is Saturday in Colombia whatever the time zone the
 * tests run in: the hours of today are those of day 6 (add-store-open-status design D-6).
 */
export const SATURDAY = new Date('2026-12-05T15:00:00Z');

export function storeBusiness(overrides: Partial<Business> = {}): Business {
  return {
    id: BUSINESS_ID,
    name: 'Panadería La Esquina',
    category: 'Panadería',
    locationSummary: 'Torre 2, local 3',
    hasPhysicalStore: true,
    whatsappNumber: '573001234567',
    websiteUrl: 'https://laesquina.example.com',
    openingHours: [
      { dayOfWeek: 1, opens: '07:00', closes: '19:00' },
      { dayOfWeek: 6, opens: '08:00', closes: '14:00' },
    ],
    mapsUrl: 'https://maps.app.goo.gl/abc123',
    description: 'Pan artesanal todos los días.\nTortas por encargo.',
    instagramUrl: 'https://www.instagram.com/laesquina',
    hasCatalog: true,
    closedOn: null,
    storeName: null,
    ...overrides,
  };
}

export function catalogProduct(
  id: string,
  category: string | null,
  name: string,
  overrides: Partial<CatalogProduct> = {},
): CatalogProduct {
  return { id, category, name, variant: null, price: 8000, priceNote: null, description: null, photo: null, ...overrides };
}

/**
 * Seven products in three sections: "Bebidas" with the parts "Frías" and "Calientes", "Postres", and "Otros"
 * for the products with no category (directory spec, "Store page catalog").
 */
export const storeCatalog: Catalog = {
  currency: 'COP',
  products: [
    catalogProduct('limonada', 'Bebidas / Frías', 'Limonada'),
    catalogProduct('lulo', 'Bebidas / Frías', 'Jugo natural', { variant: 'Lulo', price: 7500 }),
    catalogProduct('mora', 'Bebidas / Frías', 'Jugo natural', { variant: 'Mora', price: 7000 }),
    catalogProduct('torta', 'Postres', 'Torta del día', { price: null, priceNote: 'Precio del día' }),
    catalogProduct('tinto', 'Bebidas / Calientes', 'Tinto', { price: 2500, description: 'Café de origen.' }),
    catalogProduct('sopa', null, 'Sopa del día', { price: null }),
    catalogProduct('agua', null, 'Agua de la casa', { price: 0 }),
  ],
};

/**
 * Renders the store page of `businessId` with a fresh QueryClient, inside a router at its address. `fromTile` gives
 * that address the history state of a navigation from a directory tile (design D-3), and `adminMode` gives it `?admin`.
 */
export function renderStorePage(
  businessId: string = BUSINESS_ID,
  { fromTile = false, adminMode = false }: { fromTile?: boolean; adminMode?: boolean } = {},
) {
  const path = `/store/${businessId}${adminMode ? '?admin' : ''}`;
  return renderWithRouter(
    <QueryClientProvider client={createQueryClient()}>
      <StorePage businessId={businessId} />
    </QueryClientProvider>,
    fromTile ? { path, state: fromDirectoryState() } : { path },
  );
}
