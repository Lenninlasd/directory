import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AssistantActivity } from '../../../src/api/assistant.ts';
import type { Clock } from '../../../src/clock.ts';
import { AssistantSection } from '../../../src/features/assistant/AssistantSection.tsx';
import { EMPTY_RUN, type AssistantRun } from '../../../src/features/assistant/assistantRun.ts';
import { card } from './assistantFixtures.ts';

const CLOCK: Clock = { date: '2026-12-05', dayOfWeek: 6, minutes: 600 };

const INVITATION = 'Buscar con el asistente ↵';
const NOTICE = 'El asistente no está disponible en este momento. Estos negocios pueden servirte:';
const ERROR = 'No pudimos consultar al asistente. Presiona Enter o Buscar para intentarlo de nuevo.';

function section(run: AssistantRun | null, isError = false) {
  return <AssistantSection run={run} isError={isError} adminMode={false} clock={CLOCK} onOpen={() => {}} />;
}

/** The text on the screen, without what only screen readers get. */
function visibleText(): string {
  const copy = screen.getByRole('region', { name: 'Asistente' }).cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.sr-only').forEach((element) => element.remove());
  return copy.textContent;
}

/** What screen readers announce. */
const announced = () => screen.getByRole('status').textContent;

const skeleton = () => document.querySelector('[class*="animate-pulse"]');

const cardNames = () => screen.queryAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

// directory-assistant spec, "Assistant section", scenario "States", one test per row of its table; "Assistant text".
describe('AssistantSection', () => {
  it('has "Asistente" as a second-level heading', () => {
    render(section(null));

    expect(screen.getByRole('heading', { level: 2, name: 'Asistente' })).toBeInTheDocument();
  });

  it('shows the invitation before a run starts', () => {
    render(section(null));

    expect(visibleText()).toBe(`Asistente${INVITATION}`);
    expect(skeleton()).toBeNull();
  });

  it.each<[AssistantActivity, string]>([
    ['searching', 'Buscando en el directorio…'],
    ['checking_hours', 'Revisando horarios…'],
    ['reading_business', 'Revisando los datos del negocio…'],
  ])('shows the skeleton with the status line of the activity %s', (activity, statusLine) => {
    render(section({ ...EMPTY_RUN, activity }));

    expect(visibleText()).toBe(`Asistente${statusLine}`);
    expect(skeleton()).not.toBeNull();
  });

  it('animates the skeleton only when the system does not ask for reduced motion', () => {
    render(section(EMPTY_RUN));

    expect(skeleton()).toHaveClass('motion-safe:animate-pulse');
    expect(skeleton()).not.toHaveClass('animate-pulse');
  });

  it('shows the text as it grows, with no cards and no skeleton', () => {
    render(section({ ...EMPTY_RUN, text: 'Pizza Nostra ven' }));

    expect(visibleText()).toBe('AsistentePizza Nostra ven');
    expect(skeleton()).toBeNull();
    expect(cardNames()).toEqual([]);
  });

  it('shows the text and its cards, in the order cited', () => {
    const cards = [card(), card({ id: 'kings', name: 'Barbería Kings' })];
    render(section({ ...EMPTY_RUN, text: 'Pizza Nostra vende.', final: { type: 'answer', cards } }));

    expect(visibleText()).toContain('AsistentePizza Nostra vende.');
    expect(cardNames()).toEqual(['Pizza Nostra', 'Barbería Kings']);
  });

  it('shows the text alone for an answer with no cards', () => {
    render(section({ ...EMPTY_RUN, text: 'Solo busco en el directorio.', final: { type: 'answer', cards: [] } }));

    expect(visibleText()).toBe('AsistenteSolo busco en el directorio.');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows the notice and the retrieved cards on a fallback', () => {
    render(section({ ...EMPTY_RUN, final: { type: 'fallback', cards: [card()] } }));

    expect(visibleText()).toContain(`Asistente${NOTICE}`);
    expect(cardNames()).toEqual(['Pizza Nostra']);
  });

  it('shows only the error text after a failure, even if text had arrived', () => {
    render(section({ ...EMPTY_RUN, text: 'Pizza Nos' }, true));

    expect(visibleText()).toBe(`Asistente${ERROR}`);
    expect(skeleton()).toBeNull();
  });
});

// directory-assistant spec, "Assistant accessibility", scenario "The answer is announced once".
describe('AssistantSection: screen readers', () => {
  it('announces the answer once, at the final event, and nothing before', () => {
    const { rerender } = render(section(null));
    expect(announced()).toBe('');

    rerender(section(EMPTY_RUN));
    expect(announced()).toBe('');

    rerender(section({ ...EMPTY_RUN, text: 'Pizza Nostra' }));
    expect(announced()).toBe('');

    rerender(section({ ...EMPTY_RUN, text: 'Pizza Nostra vende.', final: { type: 'answer', cards: [card()] } }));
    expect(announced()).toBe('Pizza Nostra vende.');
  });

  it('announces the notice and the error', () => {
    const { rerender } = render(section({ ...EMPTY_RUN, final: { type: 'fallback', cards: [card()] } }));
    expect(announced()).toBe(NOTICE);

    rerender(section(EMPTY_RUN, true));
    expect(announced()).toBe(ERROR);
  });

  it.each([
    ['the skeleton and the status line', EMPTY_RUN, 'Buscando en el directorio…'],
    ['the growing text', { ...EMPTY_RUN, text: 'Pizza Nostra' }, 'Pizza Nostra'],
  ])('hides %s', (_case, run, text) => {
    render(section(run));

    const region = screen.getByRole('region', { name: 'Asistente' });
    expect(within(region).getByText(text).closest('[aria-hidden="true"]')).not.toBeNull();
  });
});
