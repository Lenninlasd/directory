import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchInput } from '../../../src/features/businesses/SearchInput.tsx';

describe('SearchInput', () => {
  it('has the accessible name "Buscar negocios"', () => {
    render(<SearchInput value="" onChange={() => {}} />);

    expect(screen.getByRole('searchbox', { name: 'Buscar negocios' })).toBeInTheDocument();
  });

  it('reports typed text through onChange', () => {
    const onChange = vi.fn();
    render(<SearchInput value="" onChange={onChange} />);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cafe' } });

    expect(onChange).toHaveBeenCalledWith('cafe');
  });

  it('shows "Borrar búsqueda" only while the field has text', () => {
    const { rerender } = render(<SearchInput value="" onChange={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Borrar búsqueda' })).not.toBeInTheDocument();

    rerender(<SearchInput value="cafe" onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Borrar búsqueda' })).toBeInTheDocument();
  });

  it('empties the field and focuses the input when "Borrar búsqueda" is clicked', () => {
    const onChange = vi.fn();
    render(<SearchInput value="cafe" onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Borrar búsqueda' }));

    expect(onChange).toHaveBeenCalledWith('');
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  // directory spec, "Search", scenarios "Asking the assistant" and "Search key on phones".
  it('shows a search key on the keyboard of a phone', () => {
    render(<SearchInput value="" onChange={() => {}} />);

    expect(screen.getByRole('searchbox')).toHaveAttribute('enterkeyhint', 'search');
  });

  it('calls onEnter once on Enter, and not on other keys', () => {
    const onEnter = vi.fn();
    render(<SearchInput value="cafe" onChange={() => {}} onEnter={onEnter} />);
    const field = screen.getByRole('searchbox');

    fireEvent.keyDown(field, { key: 'a' });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(onEnter).not.toHaveBeenCalled();

    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onEnter).toHaveBeenCalledOnce();
  });
});

// directory spec, "Search", scenarios "Example questions" to "Example questions with reduced motion".
describe('SearchInput example questions', () => {
  const PIZZA = '¿Quién vende pizza hawaiana?';
  const QUESTIONS = [
    PIZZA,
    '¿Qué barbería está abierta ahora?',
    '¿Dónde hay comida rápida?',
    '¿Quién corta la barba más barato?',
  ];

  const placeholder = () => screen.getByRole('searchbox').getAttribute('placeholder');

  /** One timer at a time, since each step starts the next one's timer when React renders it. */
  function runSteps(count: number) {
    for (let step = 0; step < count; step += 1) {
      act(() => {
        vi.runOnlyPendingTimers();
      });
    }
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('types the questions in order and starts again, without filling the field', () => {
    const onChange = vi.fn();
    render(<SearchInput value="" onChange={onChange} />);

    for (const question of [...QUESTIONS, PIZZA]) {
      expect(placeholder()).toBe('¿');
      runSteps(1);
      expect(placeholder()).toBe(question.slice(0, 2));
      runSteps(question.length - 2);
      expect(placeholder()).toBe(question);
      runSteps(1);
    }

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('searchbox')).toHaveValue('');
  });

  it('keeps a complete question for 3 seconds', () => {
    render(<SearchInput value="" onChange={() => {}} />);
    runSteps(PIZZA.length - 1);

    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(placeholder()).toBe(PIZZA);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(placeholder()).toBe('¿');
  });

  it('stops at the first focus with the current question complete, and does not type again after it', () => {
    render(<SearchInput value="" onChange={() => {}} />);
    runSteps(5);
    expect(placeholder()).toBe(PIZZA.slice(0, 6));

    fireEvent.focus(screen.getByRole('searchbox'));
    expect(placeholder()).toBe(PIZZA);
    expect(vi.getTimerCount()).toBe(0);

    fireEvent.blur(screen.getByRole('searchbox'));
    expect(placeholder()).toBe(PIZZA);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows the fixed text when the system asks for reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    render(<SearchInput value="" onChange={() => {}} />);

    expect(placeholder()).toBe('Buscar negocios o categorías');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves no timer running after it is removed', () => {
    const { unmount } = render(<SearchInput value="" onChange={() => {}} />);
    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
