import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AssistantActivity } from '../../../src/api/assistant.ts';
import { AssistantSection } from '../../../src/features/assistant/AssistantSection.tsx';
import { EMPTY_RUN, type AssistantRun } from '../../../src/features/assistant/assistantRun.ts';
import { card } from './assistantFixtures.ts';

const INVITATION = 'Buscar con el asistente ↵';
const NOTICE = 'El asistente no está disponible en este momento. Estos negocios pueden servirte:';
const ERROR = 'No pudimos consultar al asistente. Presiona Enter o Buscar para intentarlo de nuevo.';

function section(run: AssistantRun | null, isError = false) {
  return <AssistantSection run={run} isError={isError} />;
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

// directory-assistant spec, "Assistant section", scenario "States", one test per row of its table; "Assistant text".
describe('AssistantSection', () => {
  // "Assistant accessibility"; "Assistant cards": the section shows no business itself.
  it.each<[string, AssistantRun | null, boolean]>([
    ['the invitation', null, false],
    ['the skeleton', EMPTY_RUN, false],
    ['the growing text', { ...EMPTY_RUN, text: 'Pizza Nostra ven' }, false],
    ['an answer with cards', { ...EMPTY_RUN, text: 'Vende.', final: { type: 'answer', cards: [card()] } }, false],
    ['a fallback with cards', { ...EMPTY_RUN, final: { type: 'fallback', cards: [card()] } }, false],
    ['the error', EMPTY_RUN, true],
  ])('is a region named "Asistente", with no heading and no business, with %s', (_case, run, isError) => {
    render(section(run, isError));

    expect(screen.getByRole('region', { name: 'Asistente' })).toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(visibleText()).not.toContain('Asistente');
  });

  it('shows the invitation before a run starts', () => {
    render(section(null));

    expect(visibleText()).toBe(INVITATION);
    expect(skeleton()).toBeNull();
  });

  it.each<[AssistantActivity, string]>([
    ['searching', 'Buscando en el directorio…'],
    ['checking_hours', 'Revisando horarios…'],
    ['reading_business', 'Revisando los datos del negocio…'],
  ])('shows the skeleton with the status line of the activity %s', (activity, statusLine) => {
    render(section({ ...EMPTY_RUN, activity }));

    expect(visibleText()).toBe(statusLine);
    expect(skeleton()).not.toBeNull();
  });

  it('animates the skeleton only when the system does not ask for reduced motion', () => {
    render(section(EMPTY_RUN));

    expect(skeleton()).toHaveClass('motion-safe:animate-pulse');
    expect(skeleton()).not.toHaveClass('animate-pulse');
  });

  it('shows the text as it grows, with no skeleton', () => {
    render(section({ ...EMPTY_RUN, text: 'Pizza Nostra ven' }));

    expect(visibleText()).toBe('Pizza Nostra ven');
    expect(skeleton()).toBeNull();
  });

  it('shows the text of an answer, with or without cards', () => {
    const { rerender } = render(
      section({ ...EMPTY_RUN, text: 'Pizza Nostra vende.', final: { type: 'answer', cards: [card()] } }),
    );
    expect(visibleText()).toBe('Pizza Nostra vende.');

    rerender(section({ ...EMPTY_RUN, text: 'Solo busco en el directorio.', final: { type: 'answer', cards: [] } }));
    expect(visibleText()).toBe('Solo busco en el directorio.');
  });

  it('shows the notice on a fallback', () => {
    render(section({ ...EMPTY_RUN, final: { type: 'fallback', cards: [card()] } }));

    expect(visibleText()).toBe(NOTICE);
  });

  it('shows only the error text after a failure, even if text had arrived', () => {
    render(section({ ...EMPTY_RUN, text: 'Pizza Nos' }, true));

    expect(visibleText()).toBe(ERROR);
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
