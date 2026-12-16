import type { Business } from '../app/api/businesses.ts';

// Same rule as the store mock-up (src/store/catalog/order.ts): VITE_ORDER_WHATSAPP, in the uncommitted
// .env.development.local, receives the test orders. Without it, the invalid prefix 570 reaches nobody.
const TEST_WHATSAPP = import.meta.env.VITE_ORDER_WHATSAPP?.trim().replace(/^@/, '') || '570000000000';

/** Gives every store with a catalog the test number, so its order controls show and no real business gets an order. */
export function withTestWhatsapp(business: Business): Business {
  return business.hasCatalog ? { ...business, whatsappNumber: TEST_WHATSAPP } : business;
}
