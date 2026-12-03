import { formatPrice } from '../format.ts';
import type { Currency } from '../types.ts';

// VITE_ORDER_WHATSAPP, in the uncommitted .env.development.local, sends test orders to a phone number or a WhatsApp
// username. Without it, the invalid Colombian prefix 570 never reaches a real person (playground/AGENTS.md).
const WHATSAPP_CONTACT = import.meta.env.VITE_ORDER_WHATSAPP?.trim().replace(/^@/, '') || '570000000000';

export interface OrderLine {
  title: string;
  units: number;
  /** Unit price. null is "to ask". */
  price: number | null;
}

/** A list WhatsApp renders with bullets ("- ") and bold (*text*). */
export function orderMessage(businessName: string, lines: OrderLine[], currency: Currency): string {
  const total = lines.reduce((sum, { units, price }) => sum + units * (price ?? 0), 0);
  const hasUnpriced = lines.some(({ price }) => price === null);
  const totalLine =
    total === 0 && hasUnpriced
      ? '*Total: precio a consultar*'
      : `*Total: ${formatPrice(total, currency)}*${hasUnpriced ? ' + lo que falta consultar' : ''}`;

  return [
    `Hola, quiero hacer este pedido en *${businessName}*:`,
    '',
    ...lines.map(({ title, units, price }) => {
      const amount = price === null ? 'precio a consultar' : formatPrice(units * price, currency);
      return `- ${units} × ${title}: ${amount}`;
    }),
    '',
    totalLine,
  ].join('\n');
}

export function orderUrl(businessName: string, lines: OrderLine[], currency: Currency): string {
  return `https://wa.me/${WHATSAPP_CONTACT}?text=${encodeURIComponent(orderMessage(businessName, lines, currency))}`;
}
