import type { Business } from './businesses.ts';
import type { CatalogCurrency, CatalogProduct } from './catalog.ts';

/** What a run is doing (directory-assistant spec, "Assistant stream", scenario "Activities"). */
export type AssistantActivity = 'searching' | 'checking_hours' | 'reading_business';

/** The product a card cites. */
export interface AssistantProduct extends Pick<CatalogProduct, 'id' | 'name' | 'variant' | 'price' | 'priceNote'> {
  currency: CatalogCurrency;
}

/** A business the answer cites (directory-assistant spec, "Grounded citations", scenario "Card fields"). */
export interface AssistantCardData
  extends Pick<
    Business,
    | 'id'
    | 'name'
    | 'category'
    | 'locationSummary'
    | 'hasPhysicalStore'
    | 'whatsappNumber'
    | 'hasCatalog'
    | 'openingHours'
    | 'closedOn'
    | 'storeName'
  > {
  product: AssistantProduct | null;
}

/** The events of a run, except `error`, which `streamAssistant` throws. `answer` and `fallback` are final. */
export type AssistantEvent =
  | { type: 'status'; activity: AssistantActivity }
  | { type: 'text'; text: string }
  | { type: 'answer' | 'fallback'; cards: AssistantCardData[] };

export interface AssistantRequest {
  question: string;
  /** What started the run: a pause in the typing, or Enter. */
  trigger: 'pause' | 'enter';
}

function isEvent(value: unknown): value is AssistantEvent {
  const event = (value ?? {}) as Record<string, unknown>;
  switch (event.type) {
    case 'status':
      return ['searching', 'checking_hours', 'reading_business'].includes(String(event.activity));
    case 'text':
      return typeof event.text === 'string';
    case 'answer':
    case 'fallback':
      return Array.isArray(event.cards);
    default:
      return false;
  }
}

/**
 * Asks the assistant and yields the events of its run as they arrive, one JSON event per line. It throws when the
 * request fails, a line is not an event, or the stream ends with `error` or with no final event.
 *
 * VITE_ASSISTANT_URL is empty in local development, where the Vite dev server proxies `/assistant`.
 */
export async function* streamAssistant(
  { question, trigger }: AssistantRequest,
  signal: AbortSignal,
): AsyncGenerator<AssistantEvent, void> {
  const response = await fetch(`${import.meta.env.VITE_ASSISTANT_URL ?? ''}/assistant`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: question }], trigger }),
    signal,
  });
  if (response.status !== 200 || response.body === null) {
    throw new Error(`POST /assistant failed with status ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  // The end of the last chunk, which may be half a line.
  let pending = '';
  for (;;) {
    const { done, value } = await reader.read();
    const lines = (pending + decoder.decode(value, { stream: !done })).split('\n');
    pending = done ? '' : (lines.pop() ?? '');
    for (const line of lines) {
      if (line === '') {
        continue;
      }
      const event: unknown = JSON.parse(line);
      if (!isEvent(event)) {
        throw new Error('POST /assistant sent a line that is not an event, or the error event');
      }
      yield event;
      if (event.type === 'answer' || event.type === 'fallback') {
        return;
      }
    }
    if (done) {
      throw new Error('POST /assistant ended without a final event');
    }
  }
}
