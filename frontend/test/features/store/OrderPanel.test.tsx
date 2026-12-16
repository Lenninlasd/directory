import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from '../../../src/api/catalog.ts';
import { buildWhatsappUrl } from '../../../src/features/businesses/whatsapp.ts';
import {
  addUnit,
  orderLines,
  orderSummary,
  removeLine,
  removeUnit,
  type Order,
} from '../../../src/features/store/order.ts';
import { orderMessage } from '../../../src/features/store/orderMessage.ts';
import { OrderPanel } from '../../../src/features/store/OrderPanel.tsx';
import { catalogProduct } from './storeFixtures.tsx';

const WHATSAPP = '573001234567';

const limonada = catalogProduct('limonada', 'Bebidas', 'Limonada', { price: 8000 });
const tinto = catalogProduct('tinto', 'Bebidas', 'Tinto', { price: 4500 });
const mora = catalogProduct('mora', 'Bebidas', 'Jugo natural', { variant: 'Mora', price: 7000 });
const sopa = catalogProduct('sopa', null, 'Sopa del día', { price: null, priceNote: 'Precio del día' });
const agua = catalogProduct('agua', null, 'Agua de la casa', { price: 0 });
const products: CatalogProduct[] = [limonada, tinto, mora, sopa, agua];

/** The panel over a real order, so its changes and the focus after them can be seen. */
function Harness({ initialOrder, canOrder = true }: { initialOrder: Order; canOrder?: boolean }) {
  const [order, setOrder] = useState<Order>(initialOrder);
  const lines = orderLines(order, products);
  return (
    <OrderPanel
      businessName="Panadería La Esquina"
      whatsappNumber={WHATSAPP}
      currency="COP"
      lines={lines}
      summary={orderSummary(lines)}
      onAdd={(id) => setOrder((current) => addUnit(current, id))}
      onRemove={(id) => setOrder((current) => removeUnit(current, id))}
      onRemoveLine={(id) => setOrder((current) => removeLine(current, id))}
      onClear={() => setOrder({})}
      canOrder={canOrder}
    />
  );
}

function renderPanel(initialOrder: Order, { canOrder = true }: { canOrder?: boolean } = {}) {
  return render(<Harness initialOrder={initialOrder} canOrder={canOrder} />);
}

function lineItems(): HTMLElement[] {
  return within(screen.getByRole('list')).getAllByRole('listitem');
}

function heading(): HTMLElement {
  return screen.getByRole('heading', { level: 2, name: 'Tu pedido' });
}

// The DOM queries normalize whitespace, the non-breaking space of prices included, so prices are written here with
// a plain space.

// directory spec, "Store page order panel"; add-store-page design D-15.
describe('OrderPanel', () => {
  it('shows the two texts of an empty order, with no total, no "Vaciar", and no send link', () => {
    renderPanel({});

    expect(screen.getByText('Aún no has elegido nada.')).toBeInTheDocument();
    expect(screen.getByText('Toca + en cualquier producto para empezar tu pedido.')).toBeInTheDocument();
    expect(screen.queryByText('Total')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vaciar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Enviar pedido por WhatsApp' })).not.toBeInTheDocument();
    expect(heading().nextElementSibling).toBeNull();
  });

  it('lists the lines in catalog order, each with its product, control, remove button, and amount', () => {
    renderPanel({ sopa: 1, limonada: 3, mora: 1 });

    const [first, second, third] = lineItems();
    expect(lineItems()).toHaveLength(3);
    expect(first).toHaveTextContent('Limonada');
    expect(first).toHaveTextContent('$ 24.000$ 8.000 c/u');
    expect(within(first as HTMLElement).getByRole('button', { name: 'Quitar uno: Limonada' })).toBeInTheDocument();
    expect(within(first as HTMLElement).getByText('3')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByRole('button', { name: 'Agregar Limonada' })).toBeInTheDocument();
    expect(within(first as HTMLElement).getByRole('button', { name: 'Eliminar Limonada del pedido' })).toBeInTheDocument();
    // One unit shows no "c/u".
    expect(second).toHaveTextContent('Jugo natural Mora');
    expect(second).toHaveTextContent('$ 7.000');
    expect(second).not.toHaveTextContent('c/u');
    // No price, even with a price note.
    expect(third).toHaveTextContent('Sopa del día');
    expect(third).toHaveTextContent('A consultar');
    expect(third).not.toHaveTextContent('Precio del día');
  });

  it('changes the units of a line with its control', () => {
    renderPanel({ limonada: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Agregar Limonada' }));

    expect(lineItems()[0]).toHaveTextContent('$ 16.000$ 8.000 c/u');
  });

  it('removes a line with its remove button, and empties the order with "Vaciar"', () => {
    renderPanel({ limonada: 2, tinto: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Limonada del pedido' }));
    expect(lineItems()).toHaveLength(1);
    expect(lineItems()[0]).toHaveTextContent('Tinto');

    fireEvent.click(screen.getByRole('button', { name: 'Vaciar' }));
    expect(screen.getByText('Aún no has elegido nada.')).toBeInTheDocument();
  });

  it.each([
    ['2 × 8000 and 1 × 4500', { limonada: 2, tinto: 1 }, '3', '$ 20.500'],
    ['2 × 8000 and 1 product with no price', { limonada: 2, sopa: 1 }, '3', '$ 16.000+ lo que falta consultar'],
    ['only products with no price', { sopa: 2 }, '2', 'Precio a consultar'],
    ['only products at 0', { agua: 2 }, '2', 'Gratis'],
  ])('shows the count and the total of %s', (_order, order, count, total) => {
    renderPanel(order);

    expect(heading().nextElementSibling).toHaveTextContent(count);
    const totalRow = screen.getByText('Total').parentElement;
    expect(totalRow).toHaveTextContent(`Total${total}`);
  });

  it('links "Enviar pedido por WhatsApp", with no glyph, to the number with the order message', () => {
    renderPanel({ limonada: 2, sopa: 1 });

    const send = screen.getByRole('link', { name: 'Enviar pedido por WhatsApp' });
    const lines = orderLines({ limonada: 2, sopa: 1 }, products);
    expect(send).toHaveAttribute('href', buildWhatsappUrl(WHATSAPP, orderMessage('Panadería La Esquina', lines, 'COP')));
    expect(send).toHaveAttribute('target', '_blank');
    expect(send.querySelector('svg')).toBeNull();
  });

  it('has no close button outside the side panel', () => {
    renderPanel({ limonada: 1 });

    expect(screen.queryByRole('button', { name: 'Cerrar pedido' })).not.toBeInTheDocument();
  });
});

// directory spec, "Store page order panel", scenario "Focus after a line leaves"; add-store-page design D-24.
describe('OrderPanel focus after a line leaves', () => {
  const order: Order = { limonada: 1, tinto: 1, mora: 1 };

  it('moves to the remove button of the line that took its place', () => {
    renderPanel(order);

    const remove = screen.getByRole('button', { name: 'Eliminar Tinto del pedido' });
    remove.focus();
    fireEvent.click(remove);

    expect(screen.getByRole('button', { name: 'Eliminar Jugo natural Mora del pedido' })).toHaveFocus();
  });

  it('moves to the remove button of the line before it, when it was the last line', () => {
    renderPanel(order);

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Jugo natural Mora del pedido' }));

    expect(screen.getByRole('button', { name: 'Eliminar Tinto del pedido' })).toHaveFocus();
  });

  it('moves the same way when "−" takes the line to zero', () => {
    renderPanel(order);

    fireEvent.click(screen.getByRole('button', { name: 'Quitar uno: Limonada' }));

    expect(screen.getByRole('button', { name: 'Eliminar Tinto del pedido' })).toHaveFocus();
  });

  it('stays on "−" while the line keeps units', () => {
    renderPanel({ limonada: 2 });

    const less = screen.getByRole('button', { name: 'Quitar uno: Limonada' });
    less.focus();
    fireEvent.click(less);

    expect(less).toHaveFocus();
  });

  it('moves to the heading "Tu pedido" after "Vaciar" and after the last line leaves', () => {
    renderPanel(order);
    fireEvent.click(screen.getByRole('button', { name: 'Vaciar' }));
    expect(heading()).toHaveFocus();
  });

  it('moves to the heading when the only line leaves', () => {
    renderPanel({ tinto: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Tinto del pedido' }));

    expect(heading()).toHaveFocus();
  });
});

// directory spec, "Store page while closed"; add-store-open-status design D-8.
describe('OrderPanel while the store is closed', () => {
  const SEND = 'Enviar pedido por WhatsApp';
  const CLOSED_NOTICE = 'La tienda está cerrada. Podrás enviar tu pedido cuando abra.';

  it('replaces the send link with a disabled button of the same name, under the notice', () => {
    renderPanel({ limonada: 2, sopa: 1 }, { canOrder: false });

    expect(screen.queryByRole('link', { name: SEND })).not.toBeInTheDocument();
    const send = screen.getByRole('button', { name: SEND });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(send).not.toHaveAttribute('href');
    const notice = screen.getByText(CLOSED_NOTICE);
    expect(notice.compareDocumentPosition(send) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(send).toHaveAccessibleDescription(CLOSED_NOTICE);
  });

  it('does nothing when the disabled send button is activated', () => {
    renderPanel({ limonada: 2 }, { canOrder: false });

    fireEvent.click(screen.getByRole('button', { name: SEND }));

    expect(lineItems()).toHaveLength(1);
    expect(screen.getByRole('button', { name: SEND })).toHaveAttribute('aria-disabled', 'true');
  });

  it('disables the "+" of each line, which keeps its name and adds nothing', () => {
    renderPanel({ limonada: 2 }, { canOrder: false });

    const add = screen.getByRole('button', { name: 'Agregar Limonada' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(add);

    expect(lineItems()[0]).toHaveTextContent('$ 16.000');
  });

  it('keeps "−", the remove buttons, and "Vaciar" working', () => {
    renderPanel({ limonada: 2, tinto: 1, mora: 1 }, { canOrder: false });

    fireEvent.click(screen.getByRole('button', { name: 'Quitar uno: Limonada' }));
    expect(lineItems()[0]).toHaveTextContent('$ 8.000');
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Tinto del pedido' }));
    expect(lineItems()).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Vaciar' }));
    expect(screen.getByText('Aún no has elegido nada.')).toBeInTheDocument();
  });

  it('shows no notice while the store takes orders', () => {
    renderPanel({ limonada: 1 });

    expect(screen.queryByText(CLOSED_NOTICE)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: SEND })).not.toHaveAttribute('aria-disabled');
  });
});
