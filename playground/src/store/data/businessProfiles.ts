import type { MenuSummary, OpeningHoursRange, StoreBusiness } from '../types.ts';

// Invented business data for the store mock-up. Real menus (data.local/) get invented data too: the store does
// not read the directory. Links point to example.com and numbers use the invalid prefix 570, so nothing
// reaches a real site or person (playground/AGENTS.md). That includes the Maps and Instagram links.

const range = (dayOfWeek: number, opens: string, closes: string): OpeningHoursRange => ({ dayOfWeek, opens, closes });
const days = (from: number, to: number, opens: string, closes: string) =>
  Array.from({ length: to - from + 1 }, (_, index) => range(from + index, opens, closes));

const HOURS: OpeningHoursRange[][] = [
  [...days(1, 5, '07:00', '19:00'), range(6, '08:00', '14:00')],
  [...days(1, 6, '11:30', '15:00'), ...days(1, 6, '18:00', '22:00')],
  days(2, 7, '12:00', '21:00'),
];

const DEMO: StoreBusiness = {
  name: 'Dulces de Ejemplo (inventado)',
  category: 'Postres',
  locationSummary: 'Torre 3, apartamento 402',
  hasPhysicalStore: false,
  whatsappNumber: '570000000999',
  websiteUrl: 'https://example.com/dulces-de-ejemplo',
  openingHours: [...days(1, 5, '09:00', '18:00'), range(6, '09:00', '14:00')],
  mapsUrl: 'https://example.com/maps/dulces-de-ejemplo',
  description:
    'Postres hechos en casa por encargo: tortas, galletas y brownies con ingredientes de la región.\nPedidos con un día de anticipación. Entregamos en todas las torres del conjunto.',
  instagramUrl: 'https://example.com/instagram/dulcesdeejemplo',
};

function hash(text: string): number {
  let value = 0;
  for (const character of text) value = (value * 31 + character.charCodeAt(0)) >>> 0;
  return value;
}

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The same menu always gets the same invented business. */
export function businessFor({ id, businessName }: MenuSummary): StoreBusiness {
  if (id === 'demo') return DEMO;
  const seed = hash(id);
  const handle = slug(businessName);
  return {
    name: businessName,
    category: ['Restaurante', 'Cafetería', 'Comida'][seed % 3] ?? 'Restaurante',
    locationSummary: `Local ${(seed % 20) + 1}, Centro Comercial Alameda`,
    hasPhysicalStore: true,
    whatsappNumber: `5700000${String(seed % 100000).padStart(5, '0')}`,
    websiteUrl: `https://example.com/${handle}`,
    openingHours: HOURS[seed % HOURS.length] ?? [],
    mapsUrl: `https://example.com/maps/${handle}`,
    description: `Datos de ejemplo: la dirección, el horario y los enlaces de ${businessName} son inventados para el diseño.`,
    instagramUrl: `https://example.com/instagram/${handle.replaceAll('-', '')}`,
  };
}
