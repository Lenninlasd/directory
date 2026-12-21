import type { AssistantCardData } from '../../../src/api/assistant.ts';

/** A card of an invented business, with no catalog, no WhatsApp, no hours, and no product. */
export function card(changes: Partial<AssistantCardData> = {}): AssistantCardData {
  return {
    id: 'pizza-nostra',
    name: 'Pizza Nostra',
    category: 'Comida',
    locationSummary: 'Torre 4',
    hasPhysicalStore: true,
    whatsappNumber: null,
    hasCatalog: false,
    openingHours: [],
    closedOn: null,
    storeName: null,
    product: null,
    ...changes,
  };
}
