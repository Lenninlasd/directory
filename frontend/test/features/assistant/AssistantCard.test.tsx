import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AssistantCardData, AssistantProduct } from '../../../src/api/assistant.ts';
import type { Clock } from '../../../src/clock.ts';
import { AssistantCard } from '../../../src/features/assistant/AssistantCard.tsx';
import { renderWithRouter } from '../../renderWithRouter.tsx';
import { card } from './assistantFixtures.ts';

const NBSP = '\u00a0';

/** Saturday 2026-12-05 at 13:59 in Colombia. */
const CLOCK: Clock = { date: '2026-12-05', dayOfWeek: 6, minutes: 13 * 60 + 59 };

function element(
  data: AssistantCardData,
  {
    adminMode = false,
    clock = CLOCK,
    onOpen = () => {},
  }: { adminMode?: boolean; clock?: Clock; onOpen?: (trigger: HTMLElement) => void } = {},
) {
  return <AssistantCard card={data} adminMode={adminMode} clock={clock} onOpen={onOpen} />;
}

function product(changes: Partial<AssistantProduct> = {}): AssistantProduct {
  return { id: 'hawaiana', name: 'Pizza hawaiana', variant: null, price: 28000, priceNote: null, currency: 'COP', ...changes };
}

// directory-assistant spec, "Assistant cards", scenarios "Card content" and "A card without a product".
describe('AssistantCard: content', () => {
  it('shows the name as a third-level heading, and the category and location line', () => {
    render(element(card()));

    expect(screen.getByRole('heading', { level: 3, name: 'Pizza Nostra' })).toBeInTheDocument();
    expect(screen.getByText('Comida').parentElement).toHaveTextContent('Comida · Torre 4');
  });

  it.each<[string, Partial<AssistantProduct>, string]>([
    ['a price in pesos', {}, `Pizza hawaiana · $${NBSP}28.000`],
    ['a price in euros', { price: 12.5, currency: 'EUR' }, `Pizza hawaiana · 12,50${NBSP}€`],
    ['a variant', { variant: 'Familiar' }, `Pizza hawaiana Familiar · $${NBSP}28.000`],
    ['a price of 0', { price: 0 }, 'Pizza hawaiana · Gratis'],
    ['a price note', { price: null, priceNote: 'Según el peso' }, 'Pizza hawaiana · Según el peso'],
    ['no price', { price: null }, 'Pizza hawaiana · Precio a consultar'],
  ])('shows the product with %s', (_case, changes, line) => {
    render(element(card({ product: product(changes) })));

    expect(screen.getByText(/^Pizza hawaiana/).textContent).toBe(line);
  });

  it('shows no product line without a product', () => {
    const { container } = render(element(card()));

    expect(container.textContent).toBe('Pizza NostraComida · Torre 4');
  });

  it('shows the WhatsApp button only with a number', () => {
    const { rerender } = render(element(card()));
    expect(screen.queryByRole('link')).not.toBeInTheDocument();

    rerender(element(card({ whatsappNumber: '573001234567' })));
    expect(screen.getByRole('link', { name: 'Contactar a Pizza Nostra por WhatsApp' })).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/573001234567'),
    );
  });
});

// directory-assistant spec, "Assistant cards", scenario "Open status".
describe('AssistantCard: open status', () => {
  const withHours = card({ openingHours: [{ dayOfWeek: 6, opens: '08:00', closes: '14:00' }] });

  it('follows the clock', () => {
    const { rerender } = render(element(withHours));
    expect(screen.getByText('Abierto')).toBeInTheDocument();

    rerender(element(withHours, { clock: { ...CLOCK, minutes: CLOCK.minutes + 1 } }));
    expect(screen.getByText('Cerrado')).toBeInTheDocument();
  });

  it('is "Cerrado" on a day the business closed', () => {
    render(element({ ...withHours, closedOn: '2026-12-05' }));

    expect(screen.getByText('Cerrado')).toBeInTheDocument();
  });
});

// directory-assistant spec, "Assistant cards", scenario "Opening".
describe('AssistantCard: opening', () => {
  it('has the details button of the tile without a catalog', () => {
    const onOpen = vi.fn();
    render(element(card(), { onOpen }));

    const button = screen.getByRole('button', { name: 'Ver detalles de Pizza Nostra' });
    fireEvent.click(button);

    expect(onOpen).toHaveBeenCalledExactlyOnceWith(button);
  });

  it('has the store page link of the tile with a catalog', async () => {
    const onOpen = vi.fn();
    const { router } = renderWithRouter(element(card({ hasCatalog: true }), { onOpen }));

    const link = await screen.findByRole('link', { name: 'Ver catálogo de Pizza Nostra' });
    fireEvent.click(link);

    await waitFor(() => expect(router.state.location.pathname).toBe('/store/pizza-nostra'));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(link);
  });

  it('has the details button in admin mode, even with a catalog', () => {
    render(element(card({ hasCatalog: true }), { adminMode: true }));

    expect(screen.getByRole('button', { name: 'Ver detalles de Pizza Nostra' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
