import { strings } from '../../strings.ts';

// wa.me opens the WhatsApp app when installed and WhatsApp Web otherwise (spec 001 AC-4.2).
// The contact buttons send the greeting; the order buttons of the store page send the order message
// (directory spec, "WhatsApp contact"; add-store-page design D-21).
export function buildWhatsappUrl(whatsappNumber: string, text: string = strings.whatsappGreeting): string {
  return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(text)}`;
}
