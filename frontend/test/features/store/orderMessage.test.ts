import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from '../../../src/api/catalog.ts';
import { orderLines } from '../../../src/features/store/order.ts';
import { orderMessage } from '../../../src/features/store/orderMessage.ts';

const NBSP = ' ';

function product(id: string, name: string, price: number | null, variant: string | null = null): CatalogProduct {
  return { id, category: null, name, variant, price, priceNote: null, description: null, photo: null };
}

const limonada = product('limonada', 'Limonada', 8000);
const tinto = product('tinto', 'Tinto', 4500);
const sopa = product('sopa', 'Sopa del día', null);
const mora = product('mora', 'Jugo natural', 7500, 'Mora');
const catalog = [limonada, tinto, sopa, mora];

// directory spec, "Store page order message"; add-store-page design D-21. The texts are written here
// literally, so a wording change in strings.ts fails the test.
describe('orderMessage', () => {
  it('writes the exact message of the scenario "Message format"', () => {
    const message = orderMessage('Panadería La Esquina', orderLines({ limonada: 2, sopa: 1 }, catalog), 'COP');

    expect(message).toBe(
      [
        'Hola, quiero hacer este pedido en *Panadería La Esquina*:',
        '',
        `- 2 × Limonada: $${NBSP}16.000`,
        '- 1 × Sopa del día: precio a consultar',
        '',
        `*Total: $${NBSP}16.000* + lo que falta consultar`,
      ].join('\n'),
    );
  });

  it('ends with "precio a consultar" when no product has a price', () => {
    const message = orderMessage('Panadería La Esquina', orderLines({ sopa: 2 }, catalog), 'COP');

    expect(message.split('\n').at(-1)).toBe('*Total: precio a consultar*');
  });

  it('ends with the total alone when every product has a price', () => {
    const message = orderMessage('Panadería La Esquina', orderLines({ limonada: 2, tinto: 1 }, catalog), 'COP');

    expect(message.split('\n').at(-1)).toBe(`*Total: $${NBSP}20.500*`);
  });

  it('names a size by its product name and variant, in catalog order', () => {
    const message = orderMessage('Café del Río', orderLines({ mora: 1, limonada: 1 }, catalog), 'COP');

    expect(message.split('\n').slice(2, 4)).toEqual([`- 1 × Limonada: $${NBSP}8.000`, `- 1 × Jugo natural Mora: $${NBSP}7.500`]);
  });

  it('uses the catalog currency', () => {
    const cafe = product('cafe', 'Café', 2.5);

    const message = orderMessage('Café del Río', orderLines({ cafe: 2 }, [cafe]), 'EUR');

    expect(message.split('\n').at(-1)).toBe(`*Total: 5,00${NBSP}€*`);
  });
});
